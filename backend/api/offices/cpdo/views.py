"""offices / cpdo / views implementation."""
from api.offices.cpdo.niche_layouts import NicheLayoutMixin, CanConfigureNicheLayout
import math
import re
from django.db import transaction
from django.db.models import Count, Q
from rest_framework import authentication, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from api.models import ColumbariumSlot, Cemetery, CemeterySection, RetiredCemeterySection, CemeteryPathway, BurialPlot
from api.offices.cpdo.serializers import (
    BURIAL_PLOT_LIST_FIELDS, BURIAL_PLOT_OCCUPANT_FIELDS, BurialPlotDetailSerializer,
    BurialPlotSerializer, CemeteryPathwaySerializer, CemeterySectionSerializer,
    CemeterySerializer, ColumbariumSlotSerializer,
)
from api.offices.cpdo.gis_validation import point_in_polygon
from api.offices.cpdo.niche_occupant_archive import NicheOccupantArchiveMixin
from api.offices.cemetery.plot_maintenance import PlotMaintenanceMixin
from api.offices.cemetery.burial_records import ProtectBurialRecordMixin
from api.shared.inventory_visibility import active_niches, active_plots
from api.shared.permissions import IsCPDOOrSuperAdmin, CanManagePlots, has_capability


class ColumbariumViewSet(NicheLayoutMixin, NicheOccupantArchiveMixin, ProtectBurialRecordMixin, PlotMaintenanceMixin, viewsets.ModelViewSet):
    queryset = ColumbariumSlot.objects.select_related('burial_record').order_by('section', 'floor', 'col')
    serializer_class = ColumbariumSlotSerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_permissions(self):
        if self.action == 'stack_layout':
            return [CanConfigureNicheLayout()]
        if self.action in {
            'create', 'update', 'partial_update', 'destroy', 'create_section', 'transfer', 'maintenance',
            'save_occupants', 'occupant_archives', 'archive_occupants', 'restore_occupants',
        }:
            return [CanManagePlots()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.query_params.get('scope') == 'active':
            queryset = active_niches(queryset)
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        section_filter = self.request.query_params.get('section')
        if section_filter:
            queryset = queryset.filter(section=section_filter)
        return queryset

    def list(self, request, *args, **kwargs):
        """Return the niche inventory without constructing one model serializer per row.

        The inventory screen reads every active niche at once for map and analytics
        views.  A values projection preserves the public serializer shape while
        avoiding the substantial DRF ModelSerializer overhead for large inventories.
        Detail and write endpoints continue to use the normal serializer.
        """
        fields = (
            'id', 'section', 'floor', 'col', 'slot_index', 'custom_layout',
            'status', 'name', 'cemetery_map', 'maintenance_previous_status',
            'maintenance_notes', 'created_at', 'updated_at',
            'burial_record__verification',
        )
        queryset = self.filter_queryset(self.get_queryset())
        view = request.query_params.get('view')
        if view == 'capacity':
            capacity = queryset.order_by().values('cemetery_map', 'status', 'burial_record__verification').annotate(count=Count('pk'))
            return Response({'capacity': [{
                'cemetery_map': row['cemetery_map'], 'status': row['status'],
                'burial_verification': row['burial_record__verification'], 'count': row['count'],
            } for row in capacity]})
        if view == 'workspace':
            return Response({
                'fields': [*fields[:-1], 'burial_verification'],
                'rows': list(queryset.values_list(*fields)),
            })
        rows = queryset.values(*fields)
        return Response([
            {
                **{field: row[field] for field in fields if field != 'burial_record__verification'},
                'burial_verification': row['burial_record__verification'],
            }
            for row in rows
        ])

    @action(detail=True, methods=['post'], url_path='transfer')
    def transfer(self, request, pk=None):
        target_id = str(request.data.get('target_id', '')).strip()
        if not target_id:
            return Response({'detail': 'A destination niche is required.'}, status=status.HTTP_400_BAD_REQUEST)
        if target_id == str(pk):
            return Response({'detail': 'The destination niche must be different from the source.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            slots = list(
                ColumbariumSlot.objects.select_for_update()
                .filter(pk__in=[pk, target_id])
                .order_by('pk')
            )
            slots_by_id = {slot.pk: slot for slot in slots}
            source = slots_by_id.get(str(pk))
            destination = slots_by_id.get(target_id)
            if source is None:
                return Response({'detail': 'The source niche was not found.'}, status=status.HTTP_404_NOT_FOUND)
            if destination is None:
                return Response({'detail': 'The destination niche was not found.'}, status=status.HTTP_404_NOT_FOUND)
            if source.status != 'occupied' or not source.name:
                return Response({'detail': 'Only an occupied niche with an occupant record can be transferred.'}, status=status.HTTP_409_CONFLICT)
            if destination.status != 'available':
                return Response({'detail': 'The destination niche is no longer available.'}, status=status.HTTP_409_CONFLICT)

            from api.models import BurialRecord, BurialVerificationEvent
            record = BurialRecord.objects.select_for_update().filter(niche=source).first()
            if not record or record.verification != 'confirmed':
                return Response({'detail': 'Verify this occupancy in Burial Confirmation before transferring.'}, status=409)
            if BurialRecord.objects.filter(niche=destination).exists():
                return Response({'detail': 'The destination has a protected burial record.'}, status=409)
            record.niche = destination
            record.save(update_fields=['niche', 'updated_at'])
            BurialVerificationEvent.objects.create(record=record, actor=request.user, action='transfer',
                previous_state={'niche': source.pk}, new_state={'niche': destination.pk},
                notes='Original burial date and location preserved.')

            destination.status = 'occupied'
            destination.name = source.name
            source.status = 'available'
            source.name = ''
            source.save(update_fields=['status', 'name', 'updated_at'])
            destination.save(update_fields=['status', 'name', 'updated_at'])

        return Response({
            'source': self.get_serializer(source).data,
            'destination': self.get_serializer(destination).data,
        })

    @action(detail=False, methods=['post'], url_path='create-section')
    @transaction.atomic
    def create_section(self, request):
        section = str(request.data.get('section', '')).strip()[:50]
        previous_section = str(request.data.get('previous_section', '')).strip()[:50]
        cemetery_map = str(request.data.get('cemetery_map', 'old')).lower()
        try:
            floors = int(request.data.get('floors', 1))
            columns = int(request.data.get('columns', 1))
        except (TypeError, ValueError):
            return Response({'detail': 'Floors and columns must be valid numbers.'}, status=status.HTTP_400_BAD_REQUEST)
        if not section:
            return Response({'detail': 'Section name is required.'}, status=status.HTTP_400_BAD_REQUEST)
        if cemetery_map not in {'old', 'new'}:
            return Response({'detail': 'Cemetery map must be old or new.'}, status=status.HTTP_400_BAD_REQUEST)
        saved_section = CemeterySection.objects.select_for_update().filter(cemetery__code=cemetery_map, name__iexact=section).first()
        # Older callers omit rows. Prefer the saved layout; retain two sides
        # only for legacy sections without an explicit layout configuration.
        raw_rows = request.data.get('rows', (saved_section.layout_rows if saved_section else None) or 2)
        if str(raw_rows) not in {'1', '2'}:
            return Response({'detail': 'Rows must be 1 (front only) or 2 (front and back).'}, status=status.HTTP_400_BAD_REQUEST)
        rows = int(raw_rows)
        if saved_section and saved_section.layout_rows is not None and (
            rows != saved_section.layout_rows or columns != saved_section.layout_columns
        ):
            return Response({'detail': 'Niche rows and columns must match the saved section layout.'}, status=status.HTTP_409_CONFLICT)
        retired = RetiredCemeterySection.objects.filter(cemetery__code=cemetery_map, name__iexact=section).exists()
        if (saved_section and not saved_section.is_active) or (retired and not saved_section):
            return Response({'detail': 'This section is archived or deleted. Restore or explicitly register an active section before generating niches.'}, status=status.HTTP_409_CONFLICT)
        if not 1 <= floors <= 10 or not 1 <= columns <= 132:
            return Response({'detail': 'Floors must be 1-10 and columns must be 1-132.'}, status=status.HTTP_400_BAD_REQUEST)
        total_columns = columns * rows
        if previous_section and previous_section.casefold() != section.casefold():
            previous_slots = ColumbariumSlot.objects.filter(section=previous_section, cemetery_map=cemetery_map)
            target_slots = ColumbariumSlot.objects.filter(section__iexact=section, cemetery_map=cemetery_map)
            if previous_slots.exists() and target_slots.exists():
                return Response({'detail': 'Niche records already use the new section name.'}, status=status.HTTP_409_CONFLICT)
            if previous_slots.exclude(floor__lte=floors, col__lte=total_columns).exclude(status='available', name='').exists():
                return Response({'detail': 'Occupied slots would fall outside the requested layout.'}, status=status.HTTP_409_CONFLICT)
            if previous_slots.filter(custom_layout=True, col__gt=total_columns).exists():
                return Response({'detail': 'This section has custom stack layouts outside the proposed columns. Keep those columns or edit the individual stacks first.'}, status=409)
            previous_slots.update(section=section)
        existing_slots = ColumbariumSlot.objects.filter(section=section, cemetery_map=cemetery_map)
        if existing_slots.exists():
            custom_columns = set(existing_slots.filter(custom_layout=True).values_list('col', flat=True))
            if any(column > total_columns for column in custom_columns):
                return Response({'detail': 'This section has custom stack layouts outside the proposed columns. Keep those columns or edit the individual stacks first.'}, status=409)
            existing_slots = existing_slots.exclude(col__in=custom_columns)
            protected_outside_layout = existing_slots.exclude(floor__lte=floors, col__lte=total_columns).exclude(status='available', name='')
            if protected_outside_layout.exists():
                return Response({'detail': 'The columbarium cannot be reduced because occupied slots fall outside the requested floors or columns.'}, status=status.HTTP_409_CONFLICT)
            with transaction.atomic():
                existing_slots.exclude(floor__lte=floors, col__lte=total_columns).delete()
                existing_positions = set(existing_slots.values_list('floor', 'col'))
                safe_code = re.sub(r'[^A-Z0-9]+', '-', section.upper()).strip('-') or 'SECTION'
                prefix = f'{cemetery_map.upper()}-{safe_code}'[:35]
                missing_slots = [ColumbariumSlot(
                    id=f'{prefix}-F{floor}-C{column}', section=section, floor=floor, col=column,
                    cemetery_map=cemetery_map, status='available', name='',
                ) for floor in range(1, floors + 1) for column in range(1, total_columns + 1)
                  if column not in custom_columns and (floor, column) not in existing_positions]
                ColumbariumSlot.objects.bulk_create(missing_slots)
            refreshed_slots = ColumbariumSlot.objects.filter(section=section, cemetery_map=cemetery_map)
            return Response(self.get_serializer(refreshed_slots, many=True).data, status=status.HTTP_200_OK)
        safe_code = re.sub(r'[^A-Z0-9]+', '-', section.upper()).strip('-') or 'SECTION'
        prefix = f'{cemetery_map.upper()}-{safe_code}'[:35]
        slots = [ColumbariumSlot(
            id=f'{prefix}-F{floor}-C{column}', section=section, floor=floor, col=column,
            cemetery_map=cemetery_map, status='available', name='',
        ) for floor in range(1, floors + 1) for column in range(1, total_columns + 1)]
        with transaction.atomic():
            ColumbariumSlot.objects.bulk_create(slots)
        return Response(self.get_serializer(slots, many=True).data, status=status.HTTP_201_CREATED)


class CemeteryViewSet(viewsets.ModelViewSet):
    serializer_class = CemeterySerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_queryset(self):
        return Cemetery.objects.annotate(
            section_count=Count('sections', distinct=True),
            plot_count=Count('ground_plots', distinct=True),
        ).order_by('name')

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsCPDOOrSuperAdmin()]
        return [permissions.AllowAny()]


class CemeterySectionViewSet(viewsets.ModelViewSet):
    queryset = CemeterySection.objects.all()
    serializer_class = CemeterySectionSerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsCPDOOrSuperAdmin()]
        return [permissions.AllowAny()]

    def _lock_and_revalidate(self, serializer):
        cemetery = serializer.validated_data.get('cemetery', getattr(serializer.instance, 'cemetery', None))
        ids = {cemetery.pk} if cemetery else set()
        if serializer.instance and serializer.instance.cemetery_id:
            ids.add(serializer.instance.cemetery_id)
        # Lock the cemetery even if it has no sections yet. Concurrent first
        # drawings must not both pass an empty-section overlap check.
        list(Cemetery.objects.select_for_update().filter(pk__in=ids).order_by('pk'))
        serializer.validate(serializer.validated_data)

    def perform_create(self, serializer):
        with transaction.atomic():
            self._lock_and_revalidate(serializer)
            serializer.save()

    def perform_update(self, serializer):
        old_name = serializer.instance.name
        old_code = serializer.instance.zone_code
        with transaction.atomic():
            self._lock_and_revalidate(serializer)
            section = serializer.save()
            if old_name != section.name:
                if section.cemetery_id:
                    ColumbariumSlot.objects.filter(
                        cemetery_map=section.cemetery.code, section__iexact=old_name,
                    ).update(section=section.name)
            if old_name != section.name or old_code != section.zone_code:
                section.ground_plots.update(section=(section.zone_code or section.name)[:10])
                plots = list(section.ground_plots.all())
                for plot in plots:
                    if plot.location_description.startswith(f'{old_name}, '):
                        plot.location_description = f'{section.name}{plot.location_description[len(old_name):]}'
                BurialPlot.objects.bulk_update(plots, ['location_description'])

    def get_queryset(self):
        queryset = super().get_queryset().select_related('cemetery').annotate(
            total_plots=Count('ground_plots', distinct=True),
            available_plots=Count('ground_plots', filter=Q(ground_plots__status=BurialPlot.PlotStatus.AVAILABLE), distinct=True),
            occupied_plots=Count('ground_plots', filter=Q(ground_plots__status=BurialPlot.PlotStatus.OCCUPIED), distinct=True),
            maintenance_plots=Count('ground_plots', filter=Q(ground_plots__status=BurialPlot.PlotStatus.MAINTENANCE), distinct=True),
        )
        cemetery = self.request.query_params.get('cemetery')
        if cemetery:
            queryset = queryset.filter(cemetery_id=int(cemetery)) if cemetery.isdigit() else queryset.filter(cemetery__code=cemetery)
        active_filter = self.request.query_params.get('active')
        if active_filter in ('true', '1'):
            queryset = queryset.filter(is_active=True)
        elif active_filter in ('false', '0'):
            queryset = queryset.filter(is_active=False)
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(zone_code__icontains=search))
        return queryset

    def get_serializer_context(self):
        context = super().get_serializer_context()
        # Aggregate inventory once, separately from the ground-plot join.
        # Correlated count subqueries in the GROUP BY multiplied work per plot.
        rows = ColumbariumSlot.objects.order_by().values('cemetery_map', 'section').annotate(
            total=Count('pk'), available=Count('pk', filter=Q(status='available')), stacks=Count('col', distinct=True),
        )
        context['niche_capacity'] = {(row['cemetery_map'], row['section'].strip().casefold()): row for row in rows}
        return context

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        zone = CemeterySection.objects.select_for_update().get(pk=self.get_object().pk)
        list(zone.ground_plots.select_for_update())
        if zone.is_active:
            return Response(
                {'detail': 'Active zones cannot be permanently deleted. Archive the zone first.'},
                status=status.HTTP_409_CONFLICT,
            )
        protected_plots = zone.ground_plots.exclude(
            status=BurialPlot.PlotStatus.AVAILABLE,
            assigned_to__isnull=True,
            occupied_by_application__isnull=True,
        )
        if protected_plots.exists():
            return Response(
                {'detail': 'This archived zone contains occupied, assigned, or protected grave records and cannot be permanently deleted.'},
                status=status.HTTP_409_CONFLICT,
            )
        # Columbarium slots are not related to CemeterySection at the database
        # level; they are linked by the cemetery code and section name.  Remove
        # the unused slots with the section so a deleted CPDO trial section does
        # not remain visible in Apartment Niches.  A non-available slot is
        # protected for the same reason as an occupied or assigned ground plot.
        niche_slots = ColumbariumSlot.objects.none()
        if zone.cemetery_id:
            niche_slots = ColumbariumSlot.objects.filter(
                cemetery_map=zone.cemetery.code,
                section__iexact=zone.name,
            )
        list(niche_slots.select_for_update())
        protected_niche_slots = niche_slots.exclude(status='available') | niche_slots.exclude(name='').exclude(name__isnull=True)
        if protected_niche_slots.exists():
            return Response(
                {'detail': 'This archived zone contains occupied or protected apartment niche records and cannot be permanently deleted.'},
                status=status.HTTP_409_CONFLICT,
            )
        with transaction.atomic():
            deleted_graves = zone.ground_plots.count()
            deleted_niches = niche_slots.count()
            zone.ground_plots.all().delete()
            niche_slots.delete()
            if zone.cemetery_id:
                for name in (zone.name, zone.legacy_source_name):
                    if name:
                        RetiredCemeterySection.objects.get_or_create(cemetery_id=zone.cemetery_id, name=name)
            zone.delete()
        return Response({
            'detail': 'Archived zone permanently deleted.',
            'deleted_graves': deleted_graves,
            'deleted_niches': deleted_niches,
        }, status=status.HTTP_200_OK)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        return Response({
            'type': 'FeatureCollection',
            'features': serializer.data,
            'retired_sections': list(RetiredCemeterySection.objects.values('id', 'name', 'cemetery_id', 'cemetery__code')),
        })


class CemeteryPathwayViewSet(viewsets.ModelViewSet):
    queryset = CemeteryPathway.objects.select_related('cemetery').all()
    serializer_class = CemeteryPathwaySerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsCPDOOrSuperAdmin()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = super().get_queryset()
        cemetery = self.request.query_params.get('cemetery')
        if cemetery:
            queryset = queryset.filter(cemetery_id=int(cemetery)) if cemetery.isdigit() else queryset.filter(cemetery__code=cemetery)
        active_filter = self.request.query_params.get('active')
        if active_filter in ('true', '1'):
            queryset = queryset.filter(is_active=True)
        elif active_filter in ('false', '0'):
            queryset = queryset.filter(is_active=False)
        return queryset

    def list(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.filter_queryset(self.get_queryset()), many=True)
        return Response({'type': 'FeatureCollection', 'features': serializer.data})


class BurialPlotViewSet(ProtectBurialRecordMixin, PlotMaintenanceMixin, viewsets.ModelViewSet):
    queryset = BurialPlot.objects.all().order_by('section', 'plot_number')
    serializer_class = BurialPlotSerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy', 'generate_layout', 'maintenance']:
            return [CanManagePlots()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == 'list':
            user = self.request.user
            queryset = queryset.select_related('cemetery', 'section_record', 'burial_record')
            fields = BURIAL_PLOT_LIST_FIELDS
            if has_capability(user, 'manage_burial_records') or has_capability(user, 'manage_users'):
                queryset = queryset.select_related('occupied_by_application')
                fields += BURIAL_PLOT_OCCUPANT_FIELDS
            queryset = queryset.only(*fields).order_by('section', 'plot_number', 'id')
        elif self.action not in ('summary', 'capacity'):
            queryset = queryset.select_related('cemetery', 'section_record', 'occupied_by_application', 'burial_record')
        if self.request.query_params.get('scope') == 'active':
            queryset = active_plots(queryset)
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        cemetery_filter = self.request.query_params.get('cemetery')
        if cemetery_filter:
            queryset = queryset.filter(cemetery_id=int(cemetery_filter)) if cemetery_filter.isdigit() else queryset.filter(cemetery__code=cemetery_filter)
        section_filter = self.request.query_params.get('section')
        if section_filter:
            queryset = queryset.filter(section_record_id=int(section_filter)) if section_filter.isdigit() else queryset.filter(Q(section__iexact=section_filter) | Q(section_record__name__iexact=section_filter))
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(Q(plot_id__icontains=search) | Q(legacy_plot_id__icontains=search) | Q(location_description__icontains=search) | Q(section_record__name__icontains=search))
        return queryset

    @action(detail=False, methods=['get'])
    def summary(self, request):
        queryset = self.filter_queryset(self.get_queryset())
        # Listing order (section/plot number) must not split status aggregates.
        by_status = {row['status']: row['count'] for row in queryset.order_by().values('status').annotate(count=Count('id'))}
        section_rows = queryset.values('section', 'section_record__name').annotate(
            total=Count('id'),
            available=Count('id', filter=Q(status=BurialPlot.PlotStatus.AVAILABLE)),
            occupied=Count('id', filter=Q(status=BurialPlot.PlotStatus.OCCUPIED)),
            maintenance=Count('id', filter=Q(status=BurialPlot.PlotStatus.MAINTENANCE)),
        ).order_by('section')
        return Response({
            'total': queryset.count(),
            'available': by_status.get(BurialPlot.PlotStatus.AVAILABLE, 0),
            'occupied': by_status.get(BurialPlot.PlotStatus.OCCUPIED, 0),
            'maintenance': by_status.get(BurialPlot.PlotStatus.MAINTENANCE, 0),
            'by_status': by_status,
            'sections': list(section_rows),
        })

    @action(detail=False, methods=['get'])
    def capacity(self, request):
        groups = self.filter_queryset(self.get_queryset()).order_by().values(
            'cemetery__code', 'status', 'burial_record__verification',
        ).annotate(count=Count('pk'))
        return Response({'capacity': [{
            'cemetery_code': row['cemetery__code'], 'status': row['status'],
            'burial_verification': row['burial_record__verification'], 'count': row['count'],
        } for row in groups]})

    @action(detail=False, methods=['post'], url_path='generate-layout')
    def generate_layout(self, request):
        try:
            section_id = int(request.data.get('section'))
            rows = int(request.data.get('rows'))
            columns = int(request.data.get('columns'))
            floors = int(request.data.get('floors'))
        except (TypeError, ValueError):
            return Response({'detail': 'Section, rows, columns, and floors must be valid numbers.'}, status=status.HTTP_400_BAD_REQUEST)

        if not 1 <= rows <= 50 or not 1 <= columns <= 132:
            return Response({'detail': 'Rows must be between 1 and 50 and columns between 1 and 132.'}, status=status.HTTP_400_BAD_REQUEST)
        if rows * columns > 500:
            return Response({'detail': 'A layout can contain at most 500 graves.'}, status=status.HTTP_400_BAD_REQUEST)
        if not 1 <= floors <= 10:
            return Response({'detail': 'Floors per grave must be between 1 and 10.'}, status=status.HTTP_400_BAD_REQUEST)
        orientation = str(request.data.get('orientation', 'horizontal')).lower()
        if orientation not in {'horizontal', 'vertical'}:
            return Response({'detail': 'Orientation must be horizontal or vertical.'}, status=status.HTTP_400_BAD_REQUEST)
        replace_existing = request.data.get('replace_existing') in (True, 'true', '1', 1)

        try:
            section = CemeterySection.objects.select_related('cemetery').get(pk=section_id)
        except CemeterySection.DoesNotExist:
            return Response({'detail': 'Section not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not section.cemetery_id or not section.geometry:
            return Response({'detail': 'The section must have a cemetery and saved polygon before graves can be generated.'}, status=status.HTTP_400_BAD_REQUEST)
        if not section.is_active:
            return Response({'detail': 'Restore the archived section before generating its layout.'}, status=status.HTTP_409_CONFLICT)
        existing_plots = section.ground_plots.all()
        if existing_plots.exists() and not replace_existing:
            return Response({'detail': 'This section already contains graves. Use layout update instead of duplicate generation.'}, status=status.HTTP_409_CONFLICT)
        if existing_plots.exclude(
            status=BurialPlot.PlotStatus.AVAILABLE,
            assigned_to__isnull=True,
            occupied_by_application__isnull=True,
            burial_record__isnull=True,
        ).exists():
            return Response({'detail': 'A layout containing occupied, assigned, or protected graves cannot be regenerated.'}, status=status.HTTP_409_CONFLICT)

        protected_niches = ColumbariumSlot.objects.filter(
            cemetery_map=section.cemetery.code, section__iexact=section.name,
        ).exclude(status='available', name='')
        if protected_niches.exists():
            return Response({'detail': 'A layout containing occupied or protected niches cannot be regenerated.'}, status=status.HTTP_409_CONFLICT)

        if ColumbariumSlot.objects.filter(cemetery_map=section.cemetery.code, section__iexact=section.name, custom_layout=True).exists():
            return Response({'detail': 'This section has custom stack layouts. Edit those individual stacks; regenerating their positions is blocked.'}, status=409)

        ring = section.geometry.get('coordinates', [[]])[0]
        if len(ring) < 4:
            return Response({'detail': 'The saved section polygon is invalid.'}, status=status.HTTP_400_BAD_REQUEST)
        longitudes = [float(point[0]) for point in ring[:-1]]
        latitudes = [float(point[1]) for point in ring[:-1]]
        min_lng, max_lng = min(longitudes), max(longitudes)
        min_lat, max_lat = min(latitudes), max(latitudes)
        # Stable section reference: display names and editable zone codes must
        # not leak trial labels into permanent plot identifiers.
        code = f'S{section.pk:03d}'
        cemetery_code = re.sub(r'[^A-Z0-9]+', '-', section.cemetery.code.upper()).strip('-') or 'CEM'
        section_label = (section.zone_code or section.name)[:10]
        plots = []
        plot_number = 0
        vertices = ring[:-1]
        quadrilateral = vertices if len(vertices) == 4 else None

        def horizontal_score(start, end):
            dx = (float(end[0]) - float(start[0])) * math.cos(math.radians(float(start[1])))
            dy = float(end[1]) - float(start[1])
            return abs(dx) / max(math.hypot(dx, dy), 1e-12)

        if quadrilateral:
            p0, p1, _, p3 = quadrilateral
            first_edge_is_east_west = horizontal_score(p0, p1) > horizontal_score(p3, p0)
            use_first_to_fourth = first_edge_is_east_west if orientation == 'vertical' else not first_edge_is_east_west

        def interpolate(start, end, amount):
            return [start[0] + (end[0] - start[0]) * amount, start[1] + (end[1] - start[1]) * amount]

        for row in range(1, rows + 1):
            for column in range(1, columns + 1):
                if quadrilateral:
                    p0, p1, p2, p3 = quadrilateral
                    # Choose the grid axis by geographic direction rather
                    # than the first corner of the saved polygon.
                    along = (row - 0.5) / rows
                    across = (column - 0.5) / columns
                    if use_first_to_fourth:
                        left = interpolate(p0, p3, along)
                        right = interpolate(p1, p2, along)
                    else:
                        left = interpolate(p3, p2, along)
                        right = interpolate(p0, p1, along)
                    longitude, latitude = interpolate(left, right, across)
                else:
                    if orientation == 'vertical':
                        latitude = max_lat - ((row - 0.5) / rows) * (max_lat - min_lat)
                        longitude = min_lng + ((column - 0.5) / columns) * (max_lng - min_lng)
                    else:
                        latitude = max_lat - ((column - 0.5) / columns) * (max_lat - min_lat)
                        longitude = min_lng + ((row - 0.5) / rows) * (max_lng - min_lng)
                if not point_in_polygon([longitude, latitude], section.geometry):
                    continue
                plot_number += 1
                plots.append(BurialPlot(
                    cemetery=section.cemetery,
                    section_record=section,
                    plot_id=f'{cemetery_code}-{code}-R{row:02d}-C{column:02d}'[:50],
                    section=section_label,
                    plot_number=plot_number,
                    location_description=f'{section.name}, Row {row}, Column {column}',
                    latitude=latitude,
                    longitude=longitude,
                    status=BurialPlot.PlotStatus.AVAILABLE,
                ))
        if not plots:
            return Response({'detail': 'No grave center points fit inside this polygon. Adjust the layout or section boundary.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            if replace_existing:
                existing_plots.delete()
            BurialPlot.objects.bulk_create(plots)
            section.estimated_stack_height = floors
            section.layout_orientation = orientation
            section.layout_rows = rows
            section.layout_columns = columns
            # Explicit regeneration replaces the imported legacy grid ordering.
            section.geometry = {key: value for key, value in section.geometry.items() if key != 'plot_layout'}
            section.save(update_fields=['estimated_stack_height', 'layout_orientation', 'layout_rows', 'layout_columns', 'geometry', 'updated_at'])
        return Response({
            'section': section.pk,
            'rows': rows,
            'columns': columns,
            'graves_created': len(plots),
            'floors_per_grave': floors,
            'orientation': orientation,
            'total_floor_capacity': len(plots) * floors,
        }, status=status.HTTP_201_CREATED)

    def get_serializer_class(self):
        if self.action in ['retrieve', 'update', 'partial_update']:
            return BurialPlotDetailSerializer
        return BurialPlotSerializer
