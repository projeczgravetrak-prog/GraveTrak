"""Archive closed office records without rejecting, cancelling or moving burials."""
from django.db import transaction
from django.utils import timezone
from django.utils.cache import patch_cache_control, patch_vary_headers
from rest_framework import authentication, mixins, permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from api.models import BurialApplication, CitizenRequest, MayorRecordArchive
from api.shared.permissions import get_role, has_capability

CLOSED_APPLICATIONS = frozenset(('completed', 'cancelled', 'rejected'))
CLOSED_REQUESTS = frozenset(('resolved', 'cancelled'))


class MayorArchiveAccess(permissions.BasePermission):
    def has_permission(self, request, view):
        return get_role(request.user) == 'mayor' and has_capability(request.user, 'manage_applications')


class ArchiveInput(serializers.Serializer):
    kind = serializers.ChoiceField(choices=('application', 'transfer'))
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=100)
    reason = serializers.CharField(max_length=500, allow_blank=True, required=False, default='')


class MayorArchiveSerializer(serializers.ModelSerializer):
    kind = serializers.SerializerMethodField()
    target_id = serializers.SerializerMethodField()
    record = serializers.SerializerMethodField()

    class Meta:
        model = MayorRecordArchive
        fields = ['id', 'kind', 'target_id', 'archived_at', 'archived_by_name', 'reason', 'restored_at', 'record']
        read_only_fields = fields

    def get_kind(self, obj):
        return 'application' if obj.application_id else 'transfer'

    def get_target_id(self, obj):
        return obj.application_id or obj.transfer_request_id

    def get_record(self, obj):
        app = obj.application or obj.transfer_request.application
        item = obj.application or obj.transfer_request
        return {
            'reference': app.application_id if app else f'Request {item.pk}',
            'applicant': app.applicant_name if obj.application_id else (item.submitted_by.get_full_name() or item.submitted_by.username),
            'deceased': app.deceased_name if app else '', 'status': item.status,
            'submitted_at': app.submitted_at if obj.application_id else item.created_at,
            'approved_at': app.approved_at if app else None,
            'completed_at': app.completed_at if app else None,
            'burial_date': app.burial_executed_date if app else None,
            'location': app.burial_location if app else '',
            'closure_reason': (app.rejection_reason or app.cancellation_reason) if obj.application_id else item.cancellation_reason,
            'message': '' if obj.application_id else item.message,
            'reply': '' if obj.application_id else item.reply,
        }


class MayorRecordArchiveViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [MayorArchiveAccess]
    serializer_class = MayorArchiveSerializer
    pagination_class = None

    def get_queryset(self):
        rows = MayorRecordArchive.objects.select_related('application', 'transfer_request__application', 'transfer_request__submitted_by')
        return rows if self.action == 'restore' else rows.filter(restored_at__isnull=True)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, private=True, no_store=True)
        patch_vary_headers(response, ['Authorization', 'Cookie'])
        return response

    @transaction.atomic
    def create(self, request):
        payload = ArchiveInput(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        ids = sorted(set(data['ids']))
        model = BurialApplication if data['kind'] == 'application' else CitizenRequest
        field = 'application' if model is BurialApplication else 'transfer_request'
        records = list(model.objects.select_for_update().filter(pk__in=ids).order_by('pk'))
        if len(records) != len(ids):
            raise NotFound('One or more records no longer exist. Refresh the list.')
        for item in records:
            if model is BurialApplication and item.status not in CLOSED_APPLICATIONS:
                raise ValidationError('Only completed, cancelled or rejected applications can be archived. Active applications must remain in their tabs.')
            if model is CitizenRequest and (item.kind != 'transfer' or item.status not in CLOSED_REQUESTS):
                raise ValidationError('Only closed transfer requests can be archived. Open requests must be processed first.')
        archived = []
        for item in records:
            row, created = MayorRecordArchive.objects.get_or_create(**{field: item}, defaults={
                'archived_by': request.user, 'archived_by_name': (request.user.get_full_name() or request.user.username)[:255],
                'reason': data['reason'],
            })
            if not created and row.restored_at is not None:
                row.archived_at = timezone.now()
                row.archived_by = request.user
                row.archived_by_name = (request.user.get_full_name() or request.user.username)[:255]
                row.reason = data['reason']
                row.restored_at = None
                row.restored_by = None
                row.save()
            archived.append(row)
        return Response(self.get_serializer(archived, many=True).data)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def restore(self, request, pk=None):
        # Match archive lock order: business record, then its archive metadata.
        initial = self.get_object()
        if initial.application_id:
            BurialApplication.objects.select_for_update().get(pk=initial.application_id)
        else:
            CitizenRequest.objects.select_for_update().get(pk=initial.transfer_request_id)
        row = MayorRecordArchive.objects.select_for_update().get(pk=initial.pk)
        if row.restored_at is None:
            row.restored_at = timezone.now()
            row.restored_by = request.user
            row.save(update_fields=['restored_at', 'restored_by'])
        return Response(self.get_serializer(row).data)
