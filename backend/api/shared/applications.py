"""shared / applications implementation."""
from rest_framework import authentication, permissions, parsers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from django.db.models import Count, Max, Prefetch
from rest_framework.decorators import action
from api.models import BurialApplication, BurialDocument, InterviewSchedule, StatusAuditLog
from api.citizen.serializers import BurialApplicationCreateSerializer
from api.offices.cpdo.serializers import BURIAL_PLOT_LIST_FIELDS, BURIAL_PLOT_OCCUPANT_FIELDS
from api.offices.mayor.serializers import BurialApplicationMayorSerializer, InterviewScheduleSerializer
from api.shared.application_serializers import BurialApplicationListSerializer, BurialApplicationDetailSerializer, BurialApplicationWorkspaceSerializer
from api.shared.permissions import CanManageApplications, has_capability
from api.shared.office_audit import private_response
from api.shared.roles import get_user_role
from api.shared.roles import is_mayor
from api.shared.roles import is_planning
from api.offices.mayor.views import MayorApplicationActions
from api.offices.mayor.application_queue import get_application_queue
from api.offices.cemetery.views import CemeteryApplicationActions
from api.citizen.views import CitizenApplicationActions


class BurialApplicationViewSet(MayorApplicationActions, CemeteryApplicationActions, CitizenApplicationActions, viewsets.ModelViewSet):
    queryset = BurialApplication.objects.all().order_by('-created_at')

    serializer_class = BurialApplicationListSerializer

    authentication_classes = [authentication.TokenAuthentication]

    parser_classes = [parsers.MultiPartParser, parsers.FormParser, parsers.JSONParser]

    def finalize_response(self, request, response, *args, **kwargs):
        return private_response(super().finalize_response(request, response, *args, **kwargs))

    def get_permissions(self):
        if self.action == 'create':
            return [permissions.AllowAny()]
        if self.action in ['update', 'partial_update', 'destroy']:
            return [CanManageApplications()]
        return [permissions.IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == 'create':
            return BurialApplicationCreateSerializer
        if self.action == 'list':
            if self.is_workspace_list():
                return BurialApplicationWorkspaceSerializer
            return BurialApplicationListSerializer
        if self.action == 'retrieve':
            if is_mayor(self.request.user):
                return BurialApplicationMayorSerializer
            return BurialApplicationDetailSerializer
        return BurialApplicationMayorSerializer

    @action(detail=False, methods=['get'], url_path='workspace-revision')
    def workspace_revision(self, request):
        if not is_mayor(request.user):
            raise PermissionDenied('This application workspace is reserved for the Mayor?s Office.')
        return Response({
            'applications': BurialApplication.objects.aggregate(count=Count('pk'), updated=Max('updated_at')),
            'appointments': InterviewSchedule.objects.aggregate(count=Count('pk'), updated=Max('updated_at')),
            'last_status_event': StatusAuditLog.objects.aggregate(last=Max('pk'))['last'],
        })

    def list(self, request, *args, **kwargs):
        if request.query_params.get('view') != 'queue':
            return super().list(request, *args, **kwargs)
        if not is_mayor(request.user):
            raise PermissionDenied('This application queue is reserved for the Mayor?s Office.')
        page, metadata = get_application_queue(self.filter_queryset(self.get_queryset()), request.query_params)
        return Response({**metadata, 'results': self.get_serializer(page.object_list, many=True).data})

    def is_workspace_list(self):
        if self.action != 'list':
            return False
        role = get_user_role(self.request.user)
        view = self.request.query_params.get('view')
        return (view == 'workspace' and role in ('mayor', 'planning', 'staff')) or (view == 'queue' and role == 'mayor')

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if self.is_workspace_list():
            fields = [field for field in BurialApplicationWorkspaceSerializer.Meta.fields
                      if field not in {'status_display', 'assigned_plot_info', 'interview_info', 'can_cancel'}]
            plot_fields = BURIAL_PLOT_LIST_FIELDS
            relations = ['interview_schedule', 'assigned_plot__cemetery', 'assigned_plot__section_record',
                         'assigned_plot__burial_record']
            if has_capability(user, 'manage_burial_records') or has_capability(user, 'manage_users'):
                relations.append('assigned_plot__occupied_by_application')
                plot_fields += BURIAL_PLOT_OCCUPANT_FIELDS
            fields.extend('assigned_plot__' + field for field in plot_fields)
            fields.extend('interview_schedule__' + field for field in InterviewScheduleSerializer.Meta.fields)
            queryset = queryset.select_related(*relations).only(*fields)
        elif self.action in ('list', 'retrieve'):
            queryset = queryset.select_related(
                'interview_schedule__created_by',
                'assigned_plot',
                'assigned_plot__cemetery',
                'assigned_plot__section_record',
                'assigned_plot__burial_record',
                'assigned_plot__occupied_by_application',
            )
        if self.action == 'list':
            if not self.is_workspace_list():
                queryset = queryset.prefetch_related('documents__verified_by')
        elif self.action == 'retrieve':
            documents = BurialDocument.objects.select_related('verified_by')
            if is_mayor(user):
                documents = documents.select_related('cause_review__verified_by')
                queryset = queryset.select_related('reviewed_by', 'assigned_plot__assigned_to').prefetch_related(
                    Prefetch('status_history', queryset=StatusAuditLog.objects.select_related('changed_by')),
                )
            queryset = queryset.prefetch_related(Prefetch('documents', queryset=documents), 'family_members')
        else:
            queryset = queryset.prefetch_related('documents', 'interview_schedule', 'status_history')
        if not user.is_authenticated:
            return BurialApplication.objects.none()
        if is_mayor(user) or is_planning(user):
            if is_mayor(user) and not self.is_workspace_list():
                queryset = queryset.prefetch_related('documents__cause_review__verified_by')
            return queryset
        if get_user_role(user) == 'staff':
            return queryset.filter(status__in=['scheduled', 'slot_assigned', 'completed'])
        return queryset.filter(submitted_by=user)
