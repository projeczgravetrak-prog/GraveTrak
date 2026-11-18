"""shared / views implementation."""
from rest_framework import authentication, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from api.models import Application, Notification, SystemSettings
from api.shared.serializers import ApplicationSerializer, NotificationSerializer, SystemSettingsSerializer
from api.shared.permissions import IsGraveTrakSuperAdmin


class ApplicationViewSet(viewsets.ModelViewSet):
    queryset = Application.objects.all().order_by('-submitted')
    serializer_class = ApplicationSerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_permissions(self):
        return [IsGraveTrakSuperAdmin()]

    def get_queryset(self):
        queryset = super().get_queryset()
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Notification.objects.all().order_by('-created_at', '-id')
    serializer_class = NotificationSerializer
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        return self.queryset.filter(recipient=user)

    @action(detail=False, methods=['get'], url_path='unread-count')
    def unread_count(self, request):
        return Response({'count': self.get_queryset().filter(read=False).count()})

    @action(detail=True, methods=['post'], url_path='mark-read')
    def mark_read(self, request, pk=None):
        notification = self.get_object()
        if not notification.read:
            notification.mark_read()
        return Response(self.get_serializer(notification).data)


class SystemSettingsViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = SystemSettings.objects.all().order_by('setting_key')
    serializer_class = SystemSettingsSerializer
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [IsGraveTrakSuperAdmin]
