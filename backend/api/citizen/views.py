"""citizen / views implementation."""
import logging
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from api.models import BurialApplication, BurialDocument, BurialPlot, InterviewSchedule
from api.offices.mayor.serializers import BurialDocumentUploadSerializer
from api.shared.workflow import ApplicationWorkflowEngine, NotificationEngine
from api.shared.roles import is_mayor

logger = logging.getLogger(__name__)


class CitizenApplicationActions:
    @transaction.atomic
    def perform_create(self, serializer):
        application = serializer.save()
        NotificationEngine.send_status_notification(application, application.status)

    def create(self, request, *args, **kwargs):
        logger.info('BurialApplication create called: user=%s, data_keys=%s, files=%s',
                    request.user if request.user.is_authenticated else 'anonymous',
                    list(request.data.keys()),
                    list(request.FILES.keys()))
        response = super().create(request, *args, **kwargs)
        logger.info('BurialApplication created response status=%s, response_data=%s', response.status_code, response.data)
        return response

    @action(detail=True, methods=['post'], url_path='upload-documents')
    @transaction.atomic
    def upload_documents(self, request, pk=None):
        application = BurialApplication.objects.select_for_update().get(pk=self.get_object().pk)
        if application.submitted_by and application.submitted_by != request.user and not is_mayor(request.user):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        if application.status not in ('pending_review', 'action_required'):
            return Response({'detail': 'Documents can only be replaced while the application is in document review.'}, status=400)

        files = request.FILES
        if not files:
            return Response({'detail': 'Choose at least one document to upload.'}, status=400)
        validated = {}
        errors = {}
        for field_name, upload in files.items():
            serializer = BurialDocumentUploadSerializer(data={'document_type': field_name, 'document_file': upload})
            if serializer.is_valid():
                validated[field_name] = serializer.validated_data['document_file']
            else:
                errors[field_name] = serializer.errors
        if errors:
            return Response({'detail': 'No documents were saved. Correct the file errors and try again.', 'errors': errors}, status=400)
        for document_type, upload in validated.items():
            BurialDocument.objects.update_or_create(
                    application=application,
                    document_type=document_type,
                    defaults={
                        'document_file': upload,
                        'uploaded_by': request.user if request.user.is_authenticated else None,
                        'verification_status': BurialDocument.VerificationStatus.PENDING_REVIEW,
                        'verified': False,
                        'verification_note': '',
                        'verified_by': None,
                        'verified_at': None,
                    }
                )

        if application.status == BurialApplication.ApplicationStatus.ACTION_REQUIRED:
            ApplicationWorkflowEngine.transition(
                application,
                BurialApplication.ApplicationStatus.PENDING_REVIEW,
                changed_by=request.user,
                reason='Corrected document uploaded; returned to document review.',
            )

        return Response({
            'uploaded': list(validated),
            'errors': [],
            'document_completeness': application.document_completeness,
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def cancel(self, request, pk=None):
        from api.citizen.citizen_requests import RequestText
        from api.models import StatusAuditLog
        application = BurialApplication.objects.select_for_update().get(pk=self.get_object().pk)
        if application.submitted_by_id != request.user.pk:
            return Response({'detail': 'Only the applicant can cancel this application.'}, status=403)
        payload = RequestText(data={'message': request.data.get('reason', '')})
        payload.is_valid(raise_exception=True)
        if application.status == 'cancelled':
            return Response({'detail': 'Application is already cancelled.', 'status': 'cancelled'})
        if (not application.can_cancel or
                BurialPlot.objects.filter(Q(assigned_to=application) | Q(occupied_by_application=application)).exists() or
                InterviewSchedule.objects.filter(application=application, status='scheduled').exists()):
            return Response({'detail': 'This application is already scheduled or assigned. Contact the office for assistance.'}, status=400)
        previous = application.status
        application.status = 'cancelled'
        application.cancellation_reason = payload.validated_data['message']
        application.cancelled_at = timezone.now()
        application.save(update_fields=['status', 'cancellation_reason', 'cancelled_at', 'updated_at'])
        StatusAuditLog.objects.create(application=application, old_status=previous, new_status='cancelled',
            changed_by=request.user, reason=application.cancellation_reason)
        return Response({'detail': 'Application cancelled.', 'status': 'cancelled'})
