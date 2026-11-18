"""Per-stack layouts. Existing slot IDs and burial links are never reassigned."""
import hashlib
import json
from django.db import transaction
from rest_framework import permissions, serializers
from rest_framework.decorators import action
from rest_framework.response import Response
from api.models import ColumbariumSlot, CemeterySection, NicheLayoutEvent, BurialRecord, MaintenanceReport
from api.shared.inventory_visibility import active_niches
from api.shared.permissions import get_role, has_capability


class CanConfigureNicheLayout(permissions.BasePermission):
    def has_permission(self, request, view):
        return get_role(request.user) in ('planning', 'mayor') and has_capability(request.user, 'manage_plots')


def layout_snapshot(slots):
    floors = max((s.floor for s in slots), default=1)
    counts = [max((s.slot_index for s in slots if s.floor == floor), default=1) for floor in range(1, floors + 1)]
    fingerprint = [(s.pk, s.floor, s.slot_index, s.updated_at.isoformat(), s.status, s.name, s.custom_layout) for s in slots]
    return {'floors': floors, 'slots_per_floor': counts,
            'version': hashlib.sha256(json.dumps(fingerprint).encode()).hexdigest(),
            'custom': any(s.custom_layout for s in slots)}


def removable_ids(slots):
    ids = [s.pk for s in slots if s.status == 'available' and not (s.name or '').strip() and not s.maintenance_notes and not s.maintenance_previous_status]
    linked = set(BurialRecord.objects.filter(niche_id__in=ids).values_list('niche_id', flat=True))
    linked.update(MaintenanceReport.objects.filter(niche_id__in=ids).values_list('niche_id', flat=True))
    return set(ids) - linked


class NicheLayoutMixin:
    @action(detail=True, methods=['get', 'post'], url_path='stack-layout')
    def stack_layout(self, request, pk=None):
        target = self.get_object()
        if not active_niches(ColumbariumSlot.objects.filter(pk=target.pk)).exists():
            return Response({'detail': 'Restore this section before editing its stacks.'}, status=409)
        with transaction.atomic():
            # Serialize layout writers, including section resizing, before slot locks.
            section = CemeterySection.objects.select_for_update().filter(cemetery__code=target.cemetery_map, name__iexact=target.section).first()
            if section and (not section.is_active or not section.cemetery.is_active):
                return Response({'detail': 'Restore this section before editing its stacks.'}, status=409)
            slots = list(ColumbariumSlot.objects.select_for_update().filter(section=target.section, cemetery_map=target.cemetery_map, col=target.col).order_by('pk'))
            if not slots or not any(s.pk == target.pk for s in slots):
                return Response({'detail': 'This stack changed. Reopen it from the inventory.'}, status=409)
            before = layout_snapshot(slots)
            if request.method == 'GET':
                return Response({**before, 'section': target.section, 'column': target.col, 'cemetery_map': target.cemetery_map})
            floors = request.data.get('floors')
            counts = request.data.get('slots_per_floor')
            if type(floors) is not int or not 1 <= floors <= 10 or not isinstance(counts, list) or len(counts) != floors or any(type(n) is not int or n not in (1, 2) for n in counts):
                raise serializers.ValidationError('Choose 1-10 floors and 1 or 2 slots for each floor.')
            if request.data.get('expected_version') != before['version']:
                return Response({'detail': 'This stack changed. Reload its layout before saving.'}, status=409)
            desired = {(floor, index) for floor, count in enumerate(counts, 1) for index in range(1, count + 1)}
            removed = [s for s in slots if (s.floor, s.slot_index) not in desired]
            if set(s.pk for s in removed) - removable_ids(removed):
                return Response({'detail': 'Cannot remove a floor or slot with an occupant, assignment, burial record, or maintenance history. Keep it in the layout.'}, status=409)
            existing = {(s.floor, s.slot_index): s for s in slots}
            # Stable parent-derived IDs; slot A keeps its existing ID, B has its own.
            prefix = hashlib.sha256(f'{target.cemetery_map}:{target.section}:{target.col}'.encode()).hexdigest()[:20]
            additions = [ColumbariumSlot(id=f'STACK-{prefix}-F{floor}-S{index}', section=target.section, cemetery_map=target.cemetery_map, col=target.col, floor=floor, slot_index=index, custom_layout=True, status='available', name='') for floor, index in sorted(desired) if (floor, index) not in existing]
            ColumbariumSlot.objects.filter(pk__in=[s.pk for s in removed]).delete()
            ColumbariumSlot.objects.filter(pk__in=[s.pk for s in slots if s not in removed]).update(custom_layout=True)
            ColumbariumSlot.objects.bulk_create(additions)
            updated = list(ColumbariumSlot.objects.filter(section=target.section, cemetery_map=target.cemetery_map, col=target.col).order_by('pk'))
            after = layout_snapshot(updated)
            if before['floors'] != floors or before['slots_per_floor'] != counts or not before['custom']:
                NicheLayoutEvent.objects.create(cemetery_map=target.cemetery_map, section=target.section, column=target.col, actor=request.user, previous_layout=before, new_layout=after)
            return Response({**after, 'slots': self.get_serializer(updated, many=True).data})
