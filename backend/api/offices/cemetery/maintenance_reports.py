"""Staff reports, CPDO scheduling, and on-site verification of repairs."""
from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import mixins, permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from api.models import MaintenanceReport, ColumbariumSlot, CemeterySection, Notification
from api.shared.permissions import get_role


class MaintenanceAccess(permissions.BasePermission):
    def has_permission(self, request, view):
        return get_role(request.user) in ('staff', 'planning')


class ReportInput(serializers.Serializer):
    niche_id = serializers.CharField(required=False, max_length=50)
    section_id = serializers.IntegerField(required=False, min_value=1)
    issue_type = serializers.ChoiceField(choices=['structure', 'cover', 'water_damage', 'drainage', 'walkway', 'other'])
    description = serializers.CharField(max_length=5000)
    urgency = serializers.ChoiceField(choices=['normal', 'urgent'])
    photo = serializers.FileField(required=False, allow_empty_file=False)

    def validate(self, data):
        if bool(data.get('niche_id')) == bool(data.get('section_id')):
            raise ValidationError('Select one saved niche or section.')
        photo = data.get('photo')
        if photo:
            if photo.size > 3 * 1024 * 1024:
                raise ValidationError({'photo': 'Photo must be at most 3 MB.'})
            signature = photo.read(12)
            photo.seek(0)
            if signature.startswith(b'\x89PNG\r\n\x1a\n'):
                data['photo_type'] = 'image/png'
            elif signature.startswith(b'\xff\xd8\xff'):
                data['photo_type'] = 'image/jpeg'
            else:
                raise ValidationError({'photo': 'Upload a JPG or PNG photo.'})
        return data


class ReportOutput(serializers.ModelSerializer):
    reported_by_name = serializers.SerializerMethodField()
    has_photo = serializers.SerializerMethodField()
    status_label = serializers.CharField(source='get_status_display')
    slot_index = serializers.IntegerField(source='niche.slot_index', read_only=True, default=None)

    def get_reported_by_name(self, obj):
        return obj.reported_by.get_full_name() or obj.reported_by.username

    def get_has_photo(self, obj):
        return bool(obj.photo_type)

    class Meta:
        model = MaintenanceReport
        fields = ['id', 'niche_id', 'section_record_id', 'cemetery_code', 'section_name', 'floor', 'column', 'slot_index',
                  'issue_type', 'description', 'urgency', 'status', 'status_label', 'scheduled_date',
                  'assigned_team', 'reported_by_name', 'has_photo', 'history', 'created_at', 'updated_at']
        read_only_fields = fields


class UpdateInput(serializers.Serializer):
    operation = serializers.ChoiceField(choices=['schedule', 'start', 'complete', 'close', 'reopen', 'request_information', 'reply', 'decline'])
    expected_updated_at = serializers.DateTimeField()
    notes = serializers.CharField(max_length=5000, allow_blank=True, default='')
    scheduled_date = serializers.DateField(required=False)
    assigned_team = serializers.CharField(max_length=160, required=False)


def record_event(report, user, notes):
    report.history = [*report.history, {
        'status': report.status, 'actor': user.get_full_name() or user.username,
        'role': get_role(user), 'notes': notes, 'at': timezone.now().isoformat(),
        'scheduled_date': report.scheduled_date.isoformat() if report.scheduled_date else None,
        'assigned_team': report.assigned_team,
    }]
    report.save()
    if get_role(user) == 'staff':
        recipients = get_user_model().objects.filter(is_active=True, profile__role__in=['planning', 'cpdo_admin'])
    else:
        recipients = get_user_model().objects.filter(pk=report.reported_by_id, is_active=True)
    location = f'{report.cemetery_code.title()} Cemetery, {report.section_name}'
    if report.niche_id:
        location += f', Floor {report.floor}, Column {report.column}, Slot {chr(64 + report.niche.slot_index)}'
    Notification.objects.bulk_create([
        Notification(recipient=recipient, notification_type='system_alert',
                     event_key=f'maintenance:{report.pk}:{len(report.history)}:{recipient.pk}',
                     title=f'Maintenance #{report.pk}: {report.get_status_display()}',
                     message=f'{location}. {notes}', send_via_email=False, send_via_sms=False)
        for recipient in recipients if recipient.pk != user.pk
    ])


class MaintenanceReportViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [permissions.IsAuthenticated, MaintenanceAccess]
    serializer_class = ReportOutput
    pagination_class = None

    def get_queryset(self):
        return MaintenanceReport.objects.select_related('reported_by', 'niche').defer('photo')

    def create(self, request):
        if get_role(request.user) != 'staff':
            raise PermissionDenied('Only Cemetery Staff can submit maintenance reports.')
        payload = ReportInput(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        with transaction.atomic():
            if data.get('niche_id'):
                niche = ColumbariumSlot.objects.select_for_update().filter(pk=data['niche_id']).first()
                if not niche:
                    raise ValidationError('This niche has no saved record. Refresh Apartment Niches.')
                section = CemeterySection.objects.filter(cemetery__code=niche.cemetery_map, name__iexact=niche.section, is_active=True).first()
                if not section:
                    raise ValidationError('This niche is not in an active mapped section.')
                target = dict(niche=niche, section_record=section, target_key=f'niche:{niche.pk}',
                              cemetery_code=niche.cemetery_map, section_name=niche.section, floor=niche.floor, column=niche.col)
            else:
                section = CemeterySection.objects.select_for_update(of=('self',)).select_related('cemetery').filter(pk=data['section_id'], is_active=True).first()
                if not section or not section.cemetery:
                    raise ValidationError('Select an active mapped section.')
                target = dict(section_record=section, target_key=f'section:{section.pk}',
                              cemetery_code=section.cemetery.code, section_name=section.name)
            if MaintenanceReport.objects.filter(target_key=target['target_key']).exclude(status__in=['closed', 'declined']).exists():
                return Response({'detail': 'An active request already exists for this location. Open it to see updates.'}, status=409)
            photo = data.get('photo')
            report = MaintenanceReport.objects.create(**target, reported_by=request.user,
                issue_type=data['issue_type'], description=data['description'], urgency=data['urgency'],
                photo=photo.read() if photo else None, photo_type=data.get('photo_type', ''))
            record_event(report, request.user, 'Report submitted to CPDO.')
        return Response(self.get_serializer(report).data, status=201)

    @action(detail=True, methods=['post'], url_path='update-status')
    def update_status(self, request, pk=None):
        payload = UpdateInput(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        operation = data['operation']
        staff_actions = {'close', 'reopen', 'reply'}
        if (operation in staff_actions) != (get_role(request.user) == 'staff'):
            raise PermissionDenied('This action belongs to the other office.')
        allowed = {
            'schedule': ('pending_review', 'scheduled'), 'start': ('scheduled',),
            'complete': ('in_progress',), 'close': ('for_verification',),
            'reopen': ('for_verification',), 'request_information': ('pending_review', 'scheduled'),
            'reply': ('needs_information',), 'decline': ('pending_review', 'needs_information', 'scheduled'),
        }
        with transaction.atomic():
            report = MaintenanceReport.objects.select_for_update().get(pk=self.get_object().pk)
            if report.updated_at != data['expected_updated_at'] or report.status not in allowed[operation]:
                return Response({'detail': 'This request changed. Refresh and review its current status.'}, status=409)
            notes = data['notes'].strip()
            if operation in ('complete', 'close', 'reopen', 'request_information', 'reply', 'decline') and not notes:
                raise ValidationError({'notes': 'Enter repair details, verification notes, or a reason.'})
            if operation == 'schedule':
                day = data.get('scheduled_date')
                team = data.get('assigned_team', '').strip()
                if not day or day < timezone.localdate() or not team:
                    raise ValidationError('Choose today or a future date and enter the assigned team/person.')
                report.scheduled_date, report.assigned_team = day, team
            if report.niche_id and operation in ('start', 'complete'):
                niche = ColumbariumSlot.objects.select_for_update().get(pk=report.niche_id)
                if operation == 'start':
                    if niche.status not in ('available', 'occupied', 'reserved'):
                        raise ValidationError('This niche is already under maintenance. Resolve its existing maintenance first.')
                    niche.maintenance_previous_status = niche.status
                    niche.status = 'maintenance'
                else:
                    if niche.status != 'maintenance':
                        raise ValidationError('The niche status changed outside this request. Ask CPDO to review it before completing.')
                    niche.status = niche.maintenance_previous_status or ('occupied' if niche.name else 'available')
                    niche.maintenance_previous_status = ''
                niche.maintenance_notes = notes or report.description
                niche.save(update_fields=['status', 'maintenance_previous_status', 'maintenance_notes', 'updated_at'])
            report.status = {'schedule': 'scheduled', 'start': 'in_progress', 'complete': 'for_verification',
                             'close': 'closed', 'reopen': 'pending_review', 'request_information': 'needs_information',
                             'reply': 'pending_review', 'decline': 'declined'}[operation]
            if operation in ('reopen', 'request_information'):
                report.scheduled_date = None
                report.assigned_team = ''
            record_event(report, request.user, notes or ('Repair scheduled.' if operation == 'schedule' else 'Repair started.'))
        return Response(self.get_serializer(report).data)

    @action(detail=True, methods=['get'])
    def photo(self, request, pk=None):
        report = self.get_object()
        if not report.photo:
            return Response({'detail': 'No photo attached.'}, status=404)
        response = HttpResponse(bytes(report.photo), content_type=report.photo_type)
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response

    @action(detail=False, methods=['get', 'post'])
    def updates(self, request):
        notices = Notification.objects.filter(recipient=request.user, event_key__startswith='maintenance:', read=False)
        if request.method == 'POST':
            ids = request.data.get('ids', [])
            if not isinstance(ids, list) or any(not isinstance(value, int) for value in ids):
                raise ValidationError('Provide notification IDs.')
            notices.filter(pk__in=ids).update(read=True, read_at=timezone.now())
            return Response({'ok': True})
        return Response([{'id': notice.pk, 'report_id': int(notice.event_key.split(':')[1]),
                          'title': notice.title, 'message': notice.message} for notice in notices[:50]])
