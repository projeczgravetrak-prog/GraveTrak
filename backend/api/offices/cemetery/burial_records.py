"""Assignment, historical verification and actual interment are separate events."""
from datetime import datetime
import re

from django.db import transaction
from django.utils import timezone
from rest_framework import permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from api.models import BurialApplication, BurialRecord, BurialVerificationEvent, ColumbariumSlot, Grave, BurialPlot, StatusAuditLog
from api.shared.permissions import get_role, has_capability


def can_confirm_burials(user):
    # Actual interment is attested by cemetery staff, even when another office
    # has Super Admin access or an explicit manage_grave_status override.
    return get_role(user) == 'staff' and has_capability(user, 'manage_grave_status')


class CanReadBurials(permissions.BasePermission):
    def has_permission(self, request, view):
        return get_role(request.user) in ('mayor', 'staff') and (
            has_capability(request.user, 'manage_burial_records')
            or has_capability(request.user, 'manage_grave_status')
        )


class CanVerifyBurials(permissions.BasePermission):
    message = 'Only cemetery staff can confirm burials or change occupancy verification.'

    def has_permission(self, request, view):
        return can_confirm_burials(request.user)


def target_field(item):
    return 'niche' if isinstance(item, ColumbariumSlot) else 'grave' if isinstance(item, Grave) else 'plot'


def record_target(record):
    return record.niche or record.grave or record.plot


def location_details(item):
    if isinstance(item, ColumbariumSlot):
        return item.cemetery_map, f"{item.get_cemetery_map_display()}: {item.section}, Floor {item.floor}, Column {item.col}{', Slot B' if item.slot_index == 2 else ''} [{item.pk}]"
    if isinstance(item, BurialPlot):
        return (item.cemetery.code if item.cemetery_id else ''), item.plot_id
    text = item.location.lower()
    return ('new' if 'new' in text else 'old' if 'old' in text else ''), f'{item.location} [{item.grave_id}]'


def track_legacy_occupancy(item):
    if item.status in ('occupied', 'reserved') or (item.status == 'maintenance' and getattr(item, 'maintenance_previous_status', '') in ('occupied', 'reserved')):
        return BurialRecord.objects.get_or_create(**{target_field(item): item}, defaults={'is_legacy': True})[0]


def reserve_record(item, application):
    return BurialRecord.objects.create(application=application, verification='reserved', **{target_field(item): item})


def legacy_lifespan(record):
    """Read a single occupant's complete dates from the established legacy format."""
    if record.application_id:
        return None, None
    item = record_target(record)
    date_token = r'(\d{1,2}/\d{1,2}/\d{4}|\d{4}-\d{2}-\d{2})'
    pair = rf'{date_token}\s+[-–]\s+{date_token}'
    # Grave records have a separate dates field; niche assignments use
    # "Name (M/D/YYYY - M/D/YYYY)". Never infer dates from years alone or
    # from labels containing several occupants.
    text = (item.dates if isinstance(item, Grave) else getattr(item, 'name', '')) or ''
    pattern = pair if isinstance(item, Grave) else rf'[^()]+\s+\({pair}\)'
    match = re.fullmatch(pattern, text.strip())
    if not match:
        return None, None
    try:
        birth, death = [datetime.strptime(value, '%m/%d/%Y' if '/' in value else '%Y-%m-%d').date()
                        for value in match.groups()]
    except ValueError:
        return None, None
    if birth > death or death > timezone.localdate() or (record.actual_burial_date and death > record.actual_burial_date):
        return None, None
    return birth, death


def application_sex(record):
    value = record.application.deceased_gender if record.application_id else None
    return value if value in ('M', 'F', 'O') else None


class BurialRecordSerializer(serializers.ModelSerializer):
    occupant = serializers.SerializerMethodField()
    location = serializers.SerializerMethodField()
    cemetery = serializers.SerializerMethodField()
    slot_status = serializers.SerializerMethodField()
    application_reference = serializers.CharField(source='application.application_id', default=None)
    verified_by_name = serializers.CharField(source='verified_by.username', default=None)
    history = serializers.SerializerMethodField()
    deceased_date_of_birth = serializers.SerializerMethodField()
    deceased_date_of_death = serializers.SerializerMethodField()
    deceased_age = serializers.IntegerField(source='application.deceased_age', read_only=True, default=None)
    deceased_gender = serializers.SerializerMethodField()
    deceased_gender_source = serializers.SerializerMethodField()

    class Meta:
        model = BurialRecord
        fields = ['id', 'application', 'application_reference', 'occupant', 'location', 'cemetery',
                  'slot_status', 'verification', 'actual_burial_date', 'burial_cemetery', 'burial_location', 'is_legacy', 'notes',
                  'verified_by_name', 'verified_at', 'updated_at', 'history',
                  'deceased_date_of_birth', 'deceased_date_of_death', 'deceased_age', 'deceased_gender', 'deceased_gender_source']
        read_only_fields = fields

    def get_occupant(self, obj):
        return obj.application.deceased_name if obj.application_id else getattr(record_target(obj), 'name', '') or 'Unnamed historical occupant'

    def get_deceased_date_of_birth(self, obj):
        value = obj.application.deceased_date_of_birth if obj.application_id else legacy_lifespan(obj)[0]
        return value.isoformat() if value else None

    def get_deceased_date_of_death(self, obj):
        value = obj.application.deceased_date_of_death if obj.application_id else legacy_lifespan(obj)[1]
        return value.isoformat() if value else None

    def get_deceased_gender(self, obj):
        return application_sex(obj) or obj.deceased_gender or None

    def get_deceased_gender_source(self, obj):
        return 'application' if application_sex(obj) else 'cemetery_record' if obj.deceased_gender else ''

    def get_location(self, obj):
        return location_details(record_target(obj))[1]

    def get_cemetery(self, obj):
        return location_details(record_target(obj))[0]

    def get_slot_status(self, obj):
        return record_target(obj).status

    def get_history(self, obj):
        if self.context.get('view') and self.context['view'].action == 'list':
            return []
        return [{'action': e.action, 'actor': e.actor.username, 'recorded_at': e.recorded_at,
                 'previous': e.previous_state, 'result': e.new_state, 'notes': e.notes}
                for e in obj.verification_events.select_related('actor').order_by('-recorded_at')[:30]]


class BurialRecordAnalyticsSerializer(BurialRecordSerializer):
    class Meta(BurialRecordSerializer.Meta):
        fields = ['id', 'verification', 'actual_burial_date', 'burial_cemetery', 'cemetery',
                  'deceased_date_of_birth', 'deceased_date_of_death', 'deceased_age', 'deceased_gender']
        read_only_fields = fields


class VerificationInput(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=['buried', 'reserved', 'unknown'], default='buried')
    actual_burial_date = serializers.DateField(required=False, allow_null=True)
    date_unknown = serializers.BooleanField(default=False)
    notes = serializers.CharField(max_length=3000, allow_blank=True, default='')
    expected_updated_at = serializers.DateTimeField(required=True)


class SexDetailsInput(serializers.Serializer):
    deceased_gender = serializers.ChoiceField(choices=['M', 'F', 'O'])
    source = serializers.CharField(max_length=3000, allow_blank=False)
    expected_updated_at = serializers.DateTimeField(required=True)


@transaction.atomic
def save_sex_details(record_id, data, actor):
    if not can_confirm_burials(actor):
        raise PermissionDenied('Only cemetery staff can update burial record sex details.')
    ref = BurialRecord.objects.get(pk=record_id)
    # Follow the same application -> record lock order as burial verification.
    app = BurialApplication.objects.select_for_update().get(pk=ref.application_id) if ref.application_id else None
    record = BurialRecord.objects.select_for_update().get(pk=record_id)
    if record.application_id != ref.application_id:
        raise ValidationError('This record changed. Refresh before saving.')
    if app and app.deceased_gender in ('M', 'F', 'O'):
        raise ValidationError('Sex is recorded in the linked application. Correct that application if needed.')
    gender, source = data['deceased_gender'], data['source'].strip()
    if not source:
        raise ValidationError({'source': 'Enter the document or register used to verify the sex.'})
    latest = record.verification_events.filter(action='sex_details').order_by('-recorded_at', '-pk').first()
    if record.deceased_gender == gender and latest and latest.actor_id == actor.pk and latest.notes == source:
        return record
    if record.updated_at != data['expected_updated_at']:
        raise ValidationError('This record changed. Refresh before saving.')
    previous = {'deceased_gender': record.deceased_gender or None}
    record.deceased_gender = gender
    record.save(update_fields=['deceased_gender', 'updated_at'])
    BurialVerificationEvent.objects.create(record=record, actor=actor, action='sex_details',
        previous_state=previous, new_state={'deceased_gender': gender}, notes=source)
    return record


def state(record):
    return {'verification': record.verification,
            'actual_burial_date': record.actual_burial_date.isoformat() if record.actual_burial_date else None}


def automatic_verification_note(outcome, historical, date_unknown=False):
    if not historical:
        return 'Burial confirmed by cemetery staff.'
    if outcome == 'reserved':
        return 'Assignment verified; burial has not yet taken place.'
    if outcome == 'unknown':
        return 'Occupancy remains unverified; space remains unavailable.'
    if date_unknown:
        return 'Occupancy verification recorded; actual burial date unknown.'
    return 'Occupancy verification recorded.'


@transaction.atomic
def verify_burial(record_id, data, actor, historical=False):
    # Protect all callers, including the legacy application completion endpoint.
    if not can_confirm_burials(actor):
        raise PermissionDenied(CanVerifyBurials.message)
    # Consistent application -> inventory -> record lock order, shared with assignment.
    ref = BurialRecord.objects.get(pk=record_id)
    app = BurialApplication.objects.select_for_update().get(pk=ref.application_id) if ref.application_id else None
    field = 'niche' if ref.niche_id else 'grave' if ref.grave_id else 'plot'
    model = {'niche': ColumbariumSlot, 'grave': Grave, 'plot': BurialPlot}[field]
    item = model.objects.select_for_update().get(pk=getattr(ref, field + '_id'))
    record = BurialRecord.objects.select_for_update().get(pk=record_id)
    if getattr(record, field + '_id') != item.pk:
        raise ValidationError('This location changed. Refresh before confirming.')
    outcome = data['outcome']
    burial_date = data.get('actual_burial_date')
    desired = {'buried': 'confirmed', 'reserved': 'reserved', 'unknown': 'pending'}[outcome]
    if not historical and (outcome != 'buried' or not burial_date or data['date_unknown']):
        raise ValidationError({'actual_burial_date': 'Enter the actual burial date to confirm burial.'})
    if outcome == 'buried' and not burial_date and not data['date_unknown']:
        raise ValidationError({'actual_burial_date': 'Enter the date or explicitly select date unknown.'})
    if burial_date and (outcome != 'buried' or data['date_unknown']):
        raise ValidationError({'actual_burial_date': 'A date applies only to a confirmed burial with a known date.'})
    if burial_date and (burial_date > timezone.localdate() or (app and burial_date < app.deceased_date_of_death)):
        raise ValidationError({'actual_burial_date': 'Burial date cannot be in the future or before the date of death.'})
    supplied_notes = data['notes'].strip()
    notes = supplied_notes or automatic_verification_note(outcome, historical, data['date_unknown'])
    # Exact repeat is idempotent, including after a request timed out.
    if record.verification == desired and record.actual_burial_date == burial_date and record.verified_at and record.notes == notes:
        return record
    if record.updated_at != data['expected_updated_at']:
        raise ValidationError('This record changed. Refresh before saving.')
    if historical and record.verification == 'confirmed' and not supplied_notes:
        raise ValidationError({'notes': 'Enter a correction reason when updating a confirmed burial record.'})
    if historical and record.verification == 'reserved' and not record.is_legacy:
        raise ValidationError('Use Confirm Burial for a new application assignment.')
    if record.verification == 'confirmed' and outcome != 'buried':
        raise ValidationError('A confirmed burial cannot be changed to awaiting burial or unknown. Review the burial record with the office.')
    if not historical and record.verification == 'confirmed':
        raise ValidationError('Use historical verification to correct an existing confirmed burial date.')
    if not historical and record.verification != 'reserved':
        raise ValidationError('Verify this existing occupancy first.')
    if item.status == 'maintenance':
        raise ValidationError('Complete maintenance before verifying occupancy.')
    if item.status not in ('occupied', 'reserved'):
        raise ValidationError('This slot is no longer held for this record. Refresh and review its assignment.')
    if app and app.status in ('cancelled', 'rejected'):
        raise ValidationError('This application is closed; review its assignment first.')
    previous = state(record)
    record.verification = desired
    record.actual_burial_date = burial_date
    record.notes = notes
    record.verified_by = actor
    record.verified_at = timezone.now()
    if outcome == 'buried' and (previous['verification'] != 'confirmed' or not record.burial_location):
        record.burial_cemetery, record.burial_location = location_details(item)
    record.save()
    # Unknown legacy occupants remain blocked, with their previous status preserved.
    if outcome != 'unknown':
        item.status = 'occupied' if outcome == 'buried' else 'reserved'
        if isinstance(item, BurialPlot) and app:
            item.assigned_to = app if outcome == 'reserved' else None
            item.occupied_by_application = app if outcome == 'buried' else None
        item.save()
    if app and outcome in ('buried', 'reserved'):
        old = app.status
        app.status = 'completed' if outcome == 'buried' else 'slot_assigned'
        app.burial_executed_date = burial_date
        app.burial_notes = notes
        if outcome == 'buried':
            app.completed_at = app.completed_at or timezone.now()
        app.save(update_fields=['status', 'burial_executed_date', 'burial_notes', 'completed_at', 'updated_at'])
        if old != app.status:
            StatusAuditLog.objects.create(application=app, old_status=old, new_status=app.status,
                changed_by=actor, reason='Historical occupancy verification.' if historical else 'Actual burial confirmed by cemetery staff.')
    BurialVerificationEvent.objects.create(record=record, actor=actor,
        action='verify' if historical else 'confirm', previous_state=previous, new_state=state(record), notes=notes)
    if app and not historical and previous['verification'] != 'confirmed':
        from api.shared.notifications import NotificationService
        NotificationService.create(app, 'burial_completed', 'Burial Completed',
            f'Cemetery staff confirmed the burial for Application {app.application_id} on {burial_date:%B %d, %Y}. '
            'Please log in to GraveTrak for complete details.', f'burial-confirmed:{record.pk}')
    return record


class BurialRecordViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [CanReadBurials]
    serializer_class = BurialRecordSerializer
    queryset = BurialRecord.objects.select_related('application', 'niche', 'grave', 'plot__cemetery', 'verified_by').order_by('-updated_at', '-pk')

    def uses_analytics_view(self):
        return self.action == 'list' and self.request.query_params.get('view') == 'analytics'

    def get_serializer_class(self):
        return BurialRecordAnalyticsSerializer if self.uses_analytics_view() else super().get_serializer_class()

    def get_queryset(self):
        if not self.uses_analytics_view():
            return super().get_queryset()
        return BurialRecord.objects.filter(verification='confirmed').select_related(
            'application', 'niche', 'grave', 'plot__cemetery',
        ).only(
            'verification', 'actual_burial_date', 'burial_cemetery', 'deceased_gender',
            'application__deceased_date_of_birth', 'application__deceased_date_of_death',
            'application__deceased_age', 'application__deceased_gender',
            'niche__name', 'niche__cemetery_map', 'niche__section', 'niche__floor', 'niche__col', 'niche__slot_index',
            'grave__dates', 'grave__location', 'grave__grave_id',
            'plot__plot_id', 'plot__cemetery__code',
        ).order_by('-updated_at', '-pk')

    def get_permissions(self):
        if self.action in ('confirm', 'verify', 'sex_details'):
            return [CanVerifyBurials()]
        return super().get_permissions()

    @action(detail=True, methods=['post'])
    def confirm(self, request, pk=None):
        return self._save(request, historical=False)

    @action(detail=True, methods=['post'])
    def verify(self, request, pk=None):
        return self._save(request, historical=True)

    @action(detail=True, methods=['post'], url_path='sex-details')
    def sex_details(self, request, pk=None):
        record = self.get_object()
        payload = SexDetailsInput(data=request.data)
        payload.is_valid(raise_exception=True)
        result = save_sex_details(record.pk, payload.validated_data, request.user)
        return Response(self.get_serializer(result).data)

    def _save(self, request, historical):
        record = self.get_object()
        payload = VerificationInput(data=request.data)
        payload.is_valid(raise_exception=True)
        result = verify_burial(record.pk, payload.validated_data, request.user, historical)
        return Response(self.get_serializer(result).data)


class ProtectBurialRecordMixin:
    @transaction.atomic
    def perform_destroy(self, instance):
        instance = type(instance).objects.select_for_update().get(pk=instance.pk)
        if getattr(instance, 'custom_layout', False):
            raise ValidationError('Use the individual plot layout editor to remove a floor or slot from this stack.')
        if hasattr(instance, 'burial_record'):
            raise ValidationError('This location has a protected burial record. Use verification or transfer instead of deleting it.')
        super().perform_destroy(instance)
