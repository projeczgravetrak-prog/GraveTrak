from django.db import transaction
from django.utils import timezone
from rest_framework import mixins, permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from api.models import OperationsReport
from api.shared.permissions import get_role, has_capability
from api.offices.cemetery.staff_reports import staff_report_payload


class ReportAccess(permissions.BasePermission):
    def has_permission(self, request, view):
        return get_role(request.user) in ('staff', 'mayor') and has_capability(request.user, 'generate_reports')


class OperationsReportSerializer(serializers.ModelSerializer):
    author = serializers.SerializerMethodField()
    acknowledged_by_name = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    is_archived = serializers.ReadOnlyField()
    archived_by_name = serializers.SerializerMethodField()
    restored_by_name = serializers.SerializerMethodField()

    def get_archived_by_name(self, obj):
        return (obj.archived_by.get_full_name() or obj.archived_by.username) if obj.archived_by else None

    def get_restored_by_name(self, obj):
        return (obj.restored_by.get_full_name() or obj.restored_by.username) if obj.restored_by else None

    def get_author(self, obj):
        return obj.submitted_by.get_full_name() or obj.submitted_by.username

    def get_acknowledged_by_name(self, obj):
        return (obj.acknowledged_by.get_full_name() or obj.acknowledged_by.username) if obj.acknowledged_by else None

    def get_status(self, obj):
        return 'acknowledged' if obj.acknowledged_at else 'pending'

    def validate(self, data):
        if data['period_from'] > data['period_to']:
            raise serializers.ValidationError('Start date must not exceed end date.')
        if data['period_to'] > timezone.localdate():
            raise serializers.ValidationError('Future report dates are not allowed.')
        return data

    class Meta:
        model = OperationsReport
        fields = ['id', 'title', 'notes', 'period_from', 'period_to', 'snapshot', 'author', 'submitted_at', 'status', 'acknowledged_at', 'acknowledged_by_name',
                  'is_archived', 'archived_at', 'archived_by_name', 'archive_reason', 'restored_at', 'restored_by_name']
        read_only_fields = ['id', 'snapshot', 'author', 'submitted_at', 'status', 'acknowledged_at', 'acknowledged_by_name',
                            'is_archived', 'archived_at', 'archived_by_name', 'archive_reason', 'restored_at', 'restored_by_name']
        extra_kwargs = {'notes': {'max_length': 10000}}


class OperationsReportViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin,
                              mixins.CreateModelMixin, viewsets.GenericViewSet):
    permission_classes = [permissions.IsAuthenticated, ReportAccess]
    serializer_class = OperationsReportSerializer
    pagination_class = None

    def get_queryset(self):
        queryset = OperationsReport.objects.select_related('submitted_by', 'acknowledged_by', 'archived_by', 'restored_by')
        return queryset if get_role(self.request.user) == 'mayor' else queryset.filter(submitted_by=self.request.user)

    def perform_create(self, serializer):
        if get_role(self.request.user) != 'staff':
            raise PermissionDenied('Only Cemetery Staff can submit operations reports.')
        start = serializer.validated_data['period_from']
        end = serializer.validated_data['period_to']
        snapshot = staff_report_payload(start, end)
        serializer.save(submitted_by=self.request.user, snapshot=snapshot)

    @action(detail=True, methods=['post'])
    def archive(self, request, pk=None):
        if get_role(request.user) != 'staff':
            raise PermissionDenied('Only the Cemetery Staff submitter can archive their own report.')
        reason = serializers.CharField(max_length=500, allow_blank=True).run_validation(request.data.get('reason', ''))
        with transaction.atomic():
            report = self.get_queryset().select_for_update(of=('self',)).get(pk=self.get_object().pk)
            if not report.is_archived:
                report.archived_at = timezone.now()
                report.archived_by = request.user
                report.archive_reason = reason
                report.restored_at = None
                report.restored_by = None
                report.save(update_fields=['archived_at', 'archived_by', 'archive_reason', 'restored_at', 'restored_by'])
        return Response(self.get_serializer(report).data)

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        if get_role(request.user) != 'staff':
            raise PermissionDenied('Only the Cemetery Staff submitter can restore their own report.')
        with transaction.atomic():
            report = self.get_queryset().select_for_update(of=('self',)).get(pk=self.get_object().pk)
            if report.is_archived:
                report.restored_at = timezone.now()
                report.restored_by = request.user
                report.save(update_fields=['restored_at', 'restored_by'])
        return Response(self.get_serializer(report).data)

    @action(detail=True, methods=['post'])
    def acknowledge(self, request, pk=None):
        if get_role(request.user) != 'mayor':
            raise PermissionDenied('Only the Mayor’s Office can acknowledge reports.')
        with transaction.atomic():
            report = self.get_queryset().select_for_update(of=('self',)).get(pk=self.get_object().pk)
            if report.acknowledged_at is None:
                report.acknowledged_by = request.user
                report.acknowledged_at = timezone.now()
                report.save(update_fields=['acknowledged_by', 'acknowledged_at'])
        return Response(self.get_serializer(report).data)
