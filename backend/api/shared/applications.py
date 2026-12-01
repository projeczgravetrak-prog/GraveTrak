"""shared / applications implementation."""
from rest_framework import authentication, permissions, parsers, viewsets
from api.models import BurialApplication
from api.citizen.serializers import BurialApplicationCreateSerializer
from api.offices.mayor.serializers import BurialApplicationMayorSerializer
from api.shared.application_serializers import BurialApplicationListSerializer, BurialApplicationDetailSerializer, BurialApplicationWorkspaceSerializer
from api.shared.permissions import CanManageApplications
from api.shared.office_audit import private_response
from api.shared.roles import get_user_role
from api.shared.roles import is_mayor
from api.shared.roles import is_planning
from api.offices.mayor.views import MayorApplicationActions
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

    def is_workspace_list(self):
        return (self.action == 'list'
                and self.request.query_params.get('view') == 'workspace'
                and is_mayor(self.request.user))

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == 'list':
            queryset = queryset.select_related(
                'interview_schedule__created_by',
                'assigned_plot',
                'assigned_plot__cemetery',
                'assigned_plot__section_record',
                'assigned_plot__burial_record',
                'assigned_plot__occupied_by_application',
            )
            if not self.is_workspace_list():
                queryset = queryset.prefetch_related('documents__verified_by')
        else:
            queryset = queryset.prefetch_related('documents', 'interview_schedule', 'status_history')
        user = self.request.user
        if not user.is_authenticated:
            return BurialApplication.objects.none()
        if is_mayor(user) or is_planning(user):
            if is_mayor(user) and not self.is_workspace_list():
                queryset = queryset.prefetch_related('documents__cause_review__verified_by')
            return queryset
        if get_user_role(user) == 'staff':
            return queryset.filter(status__in=['scheduled', 'slot_assigned', 'completed'])
        return queryset.filter(submitted_by=user)
