"""offices / cpdo / serializers implementation."""
from rest_framework import serializers
from api.shared.title_case_serializers import TitleCaseModelSerializer
from api.offices.cemetery.plot_maintenance import validate_maintenance_status
from api.shared.permissions import has_capability
from api.models import ColumbariumSlot, Cemetery, CemeterySection, CemeteryPathway, BurialPlot
from api.offices.cpdo.gis_validation import GeometryValidationError, validate_pathway_line, validate_section_polygon
from api.offices.cpdo.section_overlap import validate_section_overlap
from api.shared.serializers import OccupancySerializerMixin


class ColumbariumSlotSerializer(OccupancySerializerMixin, TitleCaseModelSerializer):
    burial_verification = serializers.CharField(source='burial_record.verification', read_only=True, default=None)
    def validate(self, attrs):
        if self.instance and self.instance.custom_layout:
            for field in ('section', 'cemetery_map', 'col', 'floor'):
                if field in attrs and attrs[field] != getattr(self.instance, field):
                    raise serializers.ValidationError({field: 'Use the individual plot layout editor to change this stack.'})
        validate_maintenance_status(self.instance, attrs)
        return super().validate(attrs)

    class Meta:
        model = ColumbariumSlot
        fields = ['id', 'section', 'floor', 'col', 'slot_index', 'custom_layout', 'status', 'name', 'cemetery_map', 'maintenance_previous_status', 'maintenance_notes', 'created_at', 'updated_at', 'burial_verification']
        read_only_fields = ['slot_index', 'custom_layout', 'maintenance_previous_status', 'maintenance_notes', 'created_at', 'updated_at']


class CemeterySerializer(serializers.ModelSerializer):
    section_count = serializers.IntegerField(read_only=True)
    plot_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Cemetery
        fields = ['id', 'code', 'name', 'is_active', 'section_count', 'plot_count', 'boundary_geometry', 'created_at', 'updated_at']
        read_only_fields = ['id', 'boundary_geometry', 'created_at', 'updated_at']


class CemeterySectionSerializer(serializers.ModelSerializer):
    type = serializers.SerializerMethodField()
    properties = serializers.SerializerMethodField()
    total_plots = serializers.IntegerField(read_only=True, default=0)
    available_plots = serializers.IntegerField(read_only=True, default=0)
    occupied_plots = serializers.IntegerField(read_only=True, default=0)
    maintenance_plots = serializers.IntegerField(read_only=True, default=0)
    occupancy_percentage = serializers.SerializerMethodField()
    layout_rows = serializers.IntegerField(read_only=True)
    layout_columns = serializers.IntegerField(read_only=True)

    class Meta:
        model = CemeterySection
        fields = ['id', 'cemetery', 'name', 'legacy_source_name', 'zone_code', 'description', 'is_active', 'display_order', 'status', 'estimated_stack_height', 'layout_orientation', 'layout_rows', 'layout_columns', 'geometry', 'total_plots', 'available_plots', 'occupied_plots', 'maintenance_plots', 'occupancy_percentage', 'type', 'properties', 'created_at', 'updated_at']
        read_only_fields = ['id', 'type', 'properties', 'total_plots', 'available_plots', 'occupied_plots', 'maintenance_plots', 'occupancy_percentage', 'created_at', 'updated_at']
        extra_kwargs = {'zone_code': {'required': False, 'allow_blank': True}}
        # The database conditional constraint handles non-empty codes. DRF's
        # generated validator incorrectly makes the legacy blank code required.
        validators = []

    def validate(self, attrs):
        cemetery = attrs.get('cemetery', getattr(self.instance, 'cemetery', None))
        if self.instance and cemetery and self.instance.ground_plots.exclude(cemetery=cemetery).exists():
            raise serializers.ValidationError({'cemetery': 'This zone contains plots belonging to another cemetery.'})
        zone_code = attrs.get('zone_code', getattr(self.instance, 'zone_code', ''))
        name = attrs.get('name', getattr(self.instance, 'name', ''))
        if name and len(name.strip()) > 50:
            raise serializers.ValidationError({'name': 'Section names must be 50 characters or fewer to match niche records.'})
        if cemetery and name:
            duplicate_name = CemeterySection.objects.filter(cemetery=cemetery, name__iexact=name.strip())
            if self.instance:
                duplicate_name = duplicate_name.exclude(pk=self.instance.pk)
            if duplicate_name.exists():
                raise serializers.ValidationError({'name': 'This section name is already used in the selected cemetery.'})
        if self.instance and cemetery and name and name.strip().casefold() != self.instance.name.casefold():
            conflicting_slots = ColumbariumSlot.objects.filter(cemetery_map=cemetery.code, section__iexact=name.strip())
            if conflicting_slots.exists():
                raise serializers.ValidationError({'name': 'Niche records already use this section name in the selected cemetery.'})
        if cemetery and zone_code:
            duplicate = CemeterySection.objects.filter(cemetery=cemetery, zone_code__iexact=zone_code.strip())
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            conflicting_section = duplicate.first()
            if conflicting_section:
                record_state = 'active' if conflicting_section.is_active else 'archived'
                raise serializers.ValidationError({'zone_code': (
                    f'Zone code {zone_code} is already used by "{conflicting_section.name}" '
                    f'({record_state}) in this cemetery.'
                )})
        geometry = attrs.get('geometry', getattr(self.instance, 'geometry', {}))
        if self.instance and self.instance.cemetery_id:
            niches = ColumbariumSlot.objects.filter(
                cemetery_map=self.instance.cemetery.code, section__iexact=self.instance.name,
            )
            protected_niches = niches.exclude(status='available', name='')
            protected_plots = self.instance.ground_plots.exclude(
                status='available', assigned_to__isnull=True, occupied_by_application__isnull=True,
            )
            boundary_changed = geometry.get('coordinates') != self.instance.geometry.get('coordinates')
            if boundary_changed and (protected_niches.exists() or protected_plots.exists()):
                raise serializers.ValidationError({'geometry': 'The boundary cannot change while this section has occupied or protected records.'})
            floors = attrs.get('estimated_stack_height', self.instance.estimated_stack_height)
            if protected_niches.filter(custom_layout=False, floor__gt=floors).exists():
                raise serializers.ValidationError({'estimated_stack_height': 'Occupied or protected niches exist above the requested level count.'})
        if 'geometry' in attrs and self.instance and self.instance.geometry.get('plot_layout') == 'legacy-two-sided':
            # Moving a boundary must not rotate/reorder its saved plot positions.
            geometry = {**geometry, 'plot_layout': 'legacy-two-sided'}
            attrs['geometry'] = geometry
        if geometry:
            if not cemetery:
                raise serializers.ValidationError({'cemetery': 'A cemetery is required when saving section geometry.'})
            try:
                validate_section_polygon(geometry, cemetery.boundary_geometry)
                spatial_change = not self.instance or (
                    geometry.get('coordinates') != self.instance.geometry.get('coordinates')
                    or cemetery.pk != self.instance.cemetery_id
                    or (not self.instance.is_active and attrs.get('is_active') is True)
                )
                if spatial_change:
                    validate_section_overlap(geometry, cemetery, self.instance, name,
                                             attrs.get('legacy_source_name', getattr(self.instance, 'legacy_source_name', '')))
            except GeometryValidationError as exc:
                raise serializers.ValidationError({'geometry': str(exc)}) from exc
        return attrs

    def get_type(self, obj):
        return 'Feature'

    def get_properties(self, obj):
        capacity = self.context.get('niche_capacity', {}).get((obj.cemetery.code if obj.cemetery else None, obj.name.strip().casefold()))
        return {
            'id': obj.id,
            'cemetery': obj.cemetery_id,
            'cemetery_code': obj.cemetery.code if obj.cemetery else None,
            'name': obj.name,
            'legacy_source_name': obj.legacy_source_name,
            'zone_code': obj.zone_code,
            'description': obj.description,
            'is_active': obj.is_active,
            'display_order': obj.display_order,
            'status': obj.status,
            'estimated_stack_height': obj.estimated_stack_height,
            'layout_orientation': obj.layout_orientation,
            'layout_rows': obj.layout_rows,
            'layout_columns': obj.layout_columns,
            'total_floor_capacity': capacity['total'] if capacity is not None else getattr(obj, 'total_plots', 0) * obj.estimated_stack_height,
            'recorded_stack_count': capacity['stacks'] if capacity is not None else None,
            'available_floor_capacity': capacity['available'] if capacity is not None else getattr(obj, 'available_plots', 0) * obj.estimated_stack_height,
            'total_plots': getattr(obj, 'total_plots', 0),
            'available_plots': getattr(obj, 'available_plots', 0),
            'occupied_plots': getattr(obj, 'occupied_plots', 0),
            'maintenance_plots': getattr(obj, 'maintenance_plots', 0),
            'occupancy_percentage': self.get_occupancy_percentage(obj),
            'has_geometry': bool(obj.geometry),
            'updated_at': obj.updated_at.isoformat() if obj.updated_at else None,
        }

    def get_occupancy_percentage(self, obj):
        total = getattr(obj, 'total_plots', 0)
        occupied = getattr(obj, 'occupied_plots', 0)
        return round((occupied / total) * 100, 1) if total else 0

    def to_representation(self, instance):
        data = super().to_representation(instance)
        return {
            'type': data['type'],
            'id': data['id'],
            'properties': data['properties'],
            'geometry': data['geometry'],
        }


class CemeteryPathwaySerializer(serializers.ModelSerializer):
    type = serializers.SerializerMethodField()
    properties = serializers.SerializerMethodField()

    class Meta:
        model = CemeteryPathway
        fields = ['id', 'cemetery', 'name', 'pathway_type', 'width_meters', 'description', 'is_active', 'geometry', 'type', 'properties', 'created_at', 'updated_at']
        read_only_fields = ['id', 'type', 'properties', 'created_at', 'updated_at']

    def validate(self, attrs):
        cemetery = attrs.get('cemetery', getattr(self.instance, 'cemetery', None))
        geometry = attrs.get('geometry', getattr(self.instance, 'geometry', {}))
        if not cemetery:
            raise serializers.ValidationError({'cemetery': 'A cemetery is required.'})
        try:
            validate_pathway_line(geometry, cemetery.boundary_geometry)
        except GeometryValidationError as exc:
            raise serializers.ValidationError({'geometry': str(exc)}) from exc
        return attrs

    def get_type(self, obj):
        return 'Feature'

    def get_properties(self, obj):
        return {
            'id': obj.id, 'cemetery': obj.cemetery_id, 'cemetery_code': obj.cemetery.code,
            'name': obj.name, 'pathway_type': obj.pathway_type,
            'width_meters': float(obj.width_meters), 'description': obj.description,
            'is_active': obj.is_active,
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        return {'type': data['type'], 'id': data['id'], 'properties': data['properties'], 'geometry': data['geometry']}


BURIAL_PLOT_LIST_FIELDS = (
    'plot_id', 'legacy_plot_id', 'cemetery', 'section_record', 'section', 'plot_number', 'status',
    'location_description', 'latitude', 'longitude', 'maintenance_previous_status', 'maintenance_notes',
    'updated_at', 'cemetery__code', 'cemetery__name', 'section_record__name', 'burial_record__verification',
)
BURIAL_PLOT_OCCUPANT_FIELDS = (
    'occupied_by_application', 'occupied_by_application__deceased_name',
    'occupied_by_application__deceased_date_of_birth', 'occupied_by_application__deceased_date_of_death',
    'occupied_by_application__burial_date',
)


class BurialPlotSerializer(OccupancySerializerMixin, serializers.ModelSerializer):
    burial_verification = serializers.CharField(source='burial_record.verification', read_only=True, default=None)
    occupant = serializers.SerializerMethodField()

    def get_occupant(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not (has_capability(user, 'manage_burial_records') or has_capability(user, 'manage_users')):
            return None
        # Use the current occupant relation, never a historical assignment.
        application = obj.occupied_by_application
        if not application:
            return None
        return {
            'name': application.deceased_name,
            'date_of_birth': application.deceased_date_of_birth,
            'date_of_death': application.deceased_date_of_death,
            'burial_date': application.burial_date,
        }

    cemetery_code = serializers.CharField(source='cemetery.code', read_only=True)
    cemetery_name = serializers.CharField(source='cemetery.name', read_only=True)
    section_name = serializers.CharField(source='section_record.name', read_only=True)

    class Meta:
        model = BurialPlot
        fields = ['id', 'plot_id', 'legacy_plot_id', 'cemetery', 'cemetery_code', 'cemetery_name', 'section_record', 'section_name', 'section', 'plot_number', 'status', 'location_description', 'latitude', 'longitude', 'maintenance_previous_status', 'maintenance_notes', 'updated_at', 'occupant', 'burial_verification']
        read_only_fields = ['id', 'legacy_plot_id', 'cemetery_code', 'cemetery_name', 'section_name', 'maintenance_previous_status', 'maintenance_notes', 'updated_at']

    def validate(self, attrs):
        cemetery = attrs.get('cemetery', getattr(self.instance, 'cemetery', None))
        section_record = attrs.get('section_record', getattr(self.instance, 'section_record', None))
        validate_maintenance_status(self.instance, attrs)
        if cemetery and section_record and section_record.cemetery_id != cemetery.id:
            raise serializers.ValidationError({'section_record': 'The selected section belongs to a different cemetery.'})
        return super().validate(attrs)


class BurialPlotDetailSerializer(BurialPlotSerializer):
    assigned_to_application = serializers.SerializerMethodField()

    class Meta:
        model = BurialPlot
        fields = BurialPlotSerializer.Meta.fields + ['assigned_to_application', 'notes']
        read_only_fields = BurialPlotSerializer.Meta.read_only_fields + ['assigned_to_application']

    def get_assigned_to_application(self, obj):
        if obj.assigned_to:
            return obj.assigned_to.application_id
        return None
