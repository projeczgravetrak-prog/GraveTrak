"""offices / cemetery / views implementation."""
from rest_framework import authentication, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from api.models import Grave
from api.offices.cemetery.serializers import GraveSerializer
from api.offices.cemetery.burial_records import ProtectBurialRecordMixin, can_confirm_burials
from api.shared.permissions import IsCemeteryStaffOrSuperAdmin


class GraveViewSet(ProtectBurialRecordMixin, viewsets.ModelViewSet):
    queryset = Grave.objects.select_related('burial_record').order_by('grave_id')
    serializer_class = GraveSerializer
    authentication_classes = [authentication.TokenAuthentication]

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsCemeteryStaffOrSuperAdmin()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        queryset = super().get_queryset()
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user if self.request.user.is_authenticated else None)


class CemeteryApplicationActions:
    @action(detail=True, methods=['post'], url_path='mark-completed')
    def mark_completed(self, request, pk=None):
        if not can_confirm_burials(request.user):
            return Response({'detail': 'Only cemetery staff can confirm an actual burial.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        from api.offices.cemetery.burial_records import VerificationInput, verify_burial, BurialRecordSerializer
        from api.models import BurialRecord
        record = BurialRecord.objects.filter(application=application).first()
        if not record:
            return Response({'detail': 'Verify the assigned location in Burial Records first.'}, status=400)
        payload = VerificationInput(data={**request.data, 'outcome': 'buried'})
        payload.is_valid(raise_exception=True)
        result = verify_burial(record.pk, payload.validated_data, request.user)
        return Response(BurialRecordSerializer(result).data)
