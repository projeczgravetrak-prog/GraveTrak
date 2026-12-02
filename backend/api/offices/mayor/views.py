"""offices / mayor / views implementation."""
import hashlib
import json
import uuid
from datetime import date, datetime
from django.http import FileResponse
from django.db import transaction
from django.utils import timezone
from rest_framework import authentication, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError
from api.models import BurialApplication, BurialDocument, InterviewSchedule, Notification
from api.offices.cemetery.serializers import GraveSerializer
from api.offices.cpdo.serializers import ColumbariumSlotSerializer
from api.offices.mayor.serializers import BurialDocumentSerializer, InterviewScheduleSerializer, AutoInterviewInputSerializer, BurialScheduleInputSerializer
from api.shared.application_serializers import BurialApplicationListSerializer
from api.shared.workflow import PlotAssignmentEngine, ApplicationWorkflowEngine, NotificationEngine
from api.shared.notifications import NotificationService, masked_owner_contact
from api.offices.mayor.appointment_scheduler import AppointmentScheduler, SchedulingError
from api.shared.permissions import has_capability
from api.shared.roles import get_user_role
from api.shared.roles import is_mayor


class MayorApplicationActions:
    def _cause_prediction_response(self, request, section):
        from django.db import connection
        from django.db.utils import OperationalError, ProgrammingError
        from api.shared.office_audit import private_response
        from .cause_forecasting import ForecastFilters, forecast_report
        if not is_mayor(request.user) or not has_capability(request.user, 'generate_reports'):
            return private_response(Response({'detail': 'Only authorized Mayor\u2019s Office users can view cause-of-death analytics.'}, status=403))
        filters = ForecastFilters(data=request.query_params)
        filters.is_valid(raise_exception=True)
        try:
            # A savepoint allows a safe schema diagnostic after a PostgreSQL error.
            with transaction.atomic():
                result = forecast_report(**filters.validated_data)
        except (OperationalError, ProgrammingError):
            if 'api_deathcertificatereview' not in connection.introspection.table_names():
                return private_response(Response({'status': 'schema_unavailable',
                    'detail': 'Cause-of-death analytics requires the existing death-certificate review migrations. An administrator must apply pending backend migrations before this module can read confirmed causes.'}, status=503))
            raise
        if section == 'history':
            result = {'history': result['history'], 'warnings': result['warnings'],
                'provenance': result['provenance'], 'is_synthetic': result['is_synthetic'],
                'checked_at': result['checked_at']}
        elif section == 'model-info':
            result = {key: value for key, value in result.items() if key not in ('history', 'historical', 'forecast', 'options')}
        return private_response(Response(result))

    @action(detail=False, methods=['get'], url_path='cause-of-death-history')
    def cause_of_death_history(self, request):
        return self._cause_prediction_response(request, 'history')

    @action(detail=False, methods=['get'], url_path='cause-of-death-forecast')
    def cause_of_death_forecast(self, request):
        return self._cause_prediction_response(request, 'forecast')

    @action(detail=False, methods=['get'], url_path='cause-of-death-model-info')
    def cause_of_death_model_info(self, request):
        return self._cause_prediction_response(request, 'model-info')

    @action(detail=False, methods=['get'], url_path='cause-of-death-analytics')
    def cause_of_death_analytics(self, request):
        if not is_mayor(request.user) or not has_capability(request.user, 'generate_reports'):
            return Response({'detail': 'Only authorized Mayor\u2019s Office users can view cause-of-death analytics.'}, status=403)
        from .cause_analytics import CauseAnalyticsFilters, cause_of_death_analytics
        from api.shared.office_audit import private_response
        filters = CauseAnalyticsFilters(data=request.query_params)
        filters.is_valid(raise_exception=True)
        return private_response(Response(cause_of_death_analytics(filters.validated_data)))

    @action(detail=True, methods=['post'], url_path='request-action')
    @transaction.atomic
    def request_action(self, request, pk=None):
        if not has_capability(request.user, 'review_documents'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        reason = request.data.get('reason', '')
        success, message = ApplicationWorkflowEngine.transition(
            application,
            BurialApplication.ApplicationStatus.ACTION_REQUIRED,
            changed_by=request.user,
            reason=reason,
        )
        if not success:
            return Response({'detail': message}, status=status.HTTP_400_BAD_REQUEST)

        application.action_required_reason = reason
        application.save()
        NotificationEngine.send_status_notification(application, application.status)
        return Response({'detail': message})

    @action(detail=True, methods=['post'], url_path='complete-document-review')
    @transaction.atomic
    def complete_document_review(self, request, pk=None):
        if not has_capability(request.user, 'review_documents') or not is_mayor(request.user):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        application = BurialApplication.objects.select_for_update().get(pk=application.pk)
        completeness = application.document_completeness
        documents = list(application.documents.order_by('pk').values('id', 'document_file', 'verification_status', 'verification_note', 'uploaded_at'))
        if any(doc['verification_status'] == 'needs_correction' for doc in documents):
            if application.status not in ('pending_review', 'action_required'):
                return Response({'detail': 'This application is no longer in document review.'}, status=400)
            if any(doc['verification_status'] == 'pending_review' for doc in documents):
                return Response({'detail': 'Review all submitted documents before finalizing corrections.'}, status=400)
            fingerprint = hashlib.sha256(json.dumps(documents, default=str, sort_keys=True).encode()).hexdigest()
            ApplicationWorkflowEngine.transition(application, 'action_required', changed_by=request.user,
                reason='Document review finalized with corrections.')
            message = f'Some documents in Burial Application {application.application_id} require correction. Please review the application and resubmit the requested documents.'
            NotificationService.create(application, 'documents_correction', 'Documents Need Correction', message,
                f'review:{application.pk}:{fingerprint}',
                f'GraveTrak: Action is required for Burial Application {application.application_id}. Some submitted documents need correction. Please log in to GraveTrak to review and resubmit them.')
            return Response({'detail': 'Review finalized. In-app notification created; external SMS delivery is not configured.',
                'status': application.status, 'document_completeness': completeness})
        if not completeness['ready_for_further_processing']:
            return Response({
                'detail': 'All required documents must be marked complete before finishing document review.',
                'document_completeness': completeness,
            }, status=status.HTTP_400_BAD_REQUEST)

        if application.status == BurialApplication.ApplicationStatus.DOCUMENTS_COMPLETE:
            return Response({
                'detail': 'Document review is already complete.',
                'status': application.status,
                'document_completeness': completeness,
            })

        success, message = ApplicationWorkflowEngine.transition(
            application,
            BurialApplication.ApplicationStatus.DOCUMENTS_COMPLETE,
            changed_by=request.user,
            reason='All required documents passed completeness review. Ready for appointment scheduling.',
        )
        if not success:
            return Response({'detail': message}, status=status.HTTP_400_BAD_REQUEST)

        return Response({
            'detail': message,
            'status': application.status,
            'status_display': application.get_status_display(),
            'document_completeness': completeness,
        })

    @action(detail=True, methods=['get', 'post'], url_path='notify')
    @transaction.atomic
    def notify(self, request, pk=None):
        if not has_capability(request.user, 'manage_applications'):
            return Response({'detail': 'Permission denied.'}, status=403)
        application = self.get_object()
        if request.method == 'GET':
            return Response({'recipient': masked_owner_contact(application), 'has_owner': bool(application.submitted_by_id)})
        application = BurialApplication.objects.select_for_update().get(pk=application.pk)
        message = request.data.get('message')
        if not isinstance(message, str) or not 1 <= len(message.strip()) <= 1000:
            return Response({'detail': 'Message must contain 1 to 1000 characters.'}, status=400)
        try:
            key = str(uuid.UUID(str(request.data.get('idempotency_key', ''))))
        except ValueError:
            return Response({'detail': 'A valid idempotency_key UUID is required.'}, status=400)
        if not application.submitted_by_id:
            return Response({'detail': 'This application has no linked applicant account; an in-app notification cannot be delivered.'}, status=400)
        event_key = f'manual:{application.pk}:{request.user.pk}:{key}'
        existing = Notification.objects.filter(event_key=event_key).first()
        if existing and existing.message != message.strip():
            return Response({'detail': 'This request key was already used for a different message.'}, status=409)
        notification = NotificationService.create(application, 'manual_notification', 'Burial Application Update',
            message.strip(), event_key,
            f'GraveTrak: Your Burial Application {application.application_id} has an important update. Please log in to GraveTrak to review the details.')
        return Response({'detail': 'In-app notification created. SMS status: ' + notification.sms_outbox.get_status_display() + '.',
            'notification_id': notification.pk, 'sms_status': notification.sms_outbox.status})

    @action(detail=True, methods=['post'], url_path='approve-and-assign')
    def approve_and_assign(self, request, pk=None):
        if not has_capability(request.user, 'manage_applications') or not has_capability(request.user, 'allocate_plots'):
            return Response({'detail': 'Permission denied.'}, status=403)
        from api.offices.mayor.application_assignment import approve_and_assign
        application, item = approve_and_assign(self.get_object().pk,
            request.data.get('type'), request.data.get('target_id'), request.user)
        serializer = ColumbariumSlotSerializer if request.data.get('type') == 'columbarium' else GraveSerializer
        return Response({'application': BurialApplicationListSerializer(application).data,
                         'location': serializer(item).data})

    @action(detail=True, methods=['post'], url_path='assign-plot')
    def assign_plot(self, request, pk=None):
        if not has_capability(request.user, 'allocate_plots'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        if not application.document_completeness['ready_for_further_processing']:
            return Response({'detail': 'All required documents must be complete before further processing.'}, status=status.HTTP_400_BAD_REQUEST)
        plot, success, message = PlotAssignmentEngine.assign_plot_to_application(application)
        if not success:
            return Response({'detail': message}, status=status.HTTP_400_BAD_REQUEST)

        NotificationEngine.send_status_notification(application, application.status)
        return Response({'detail': message, 'plot_id': plot.plot_id})

    @action(detail=True, methods=['post'], url_path='approve')
    @transaction.atomic
    def approve(self, request, pk=None):
        if not has_capability(request.user, 'manage_applications'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        if not application.document_completeness['ready_for_further_processing']:
            return Response({'detail': 'All required documents must be complete before application approval.'}, status=status.HTTP_400_BAD_REQUEST)
        reason = request.data.get('reason', '')
        success, message = ApplicationWorkflowEngine.transition(
            application,
            BurialApplication.ApplicationStatus.APPROVED,
            changed_by=request.user,
            reason=reason,
        )
        if not success:
            return Response({'detail': message}, status=status.HTTP_400_BAD_REQUEST)

        NotificationEngine.send_status_notification(application, application.status)
        return Response({'detail': message})

    @action(detail=True, methods=['post'], url_path='reject')
    @transaction.atomic
    def reject(self, request, pk=None):
        if not has_capability(request.user, 'manage_applications'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        reason = request.data.get('reason', '')
        success, message = ApplicationWorkflowEngine.transition(
            application,
            BurialApplication.ApplicationStatus.REJECTED,
            changed_by=request.user,
            reason=reason,
        )
        if not success:
            return Response({'detail': message}, status=status.HTTP_400_BAD_REQUEST)

        application.rejection_reason = reason
        application.save(update_fields=['rejection_reason'])
        NotificationEngine.send_status_notification(application, application.status)
        return Response({'detail': message})

    @action(detail=True, methods=['post'], url_path='schedule-interview')
    def schedule_interview(self, request, pk=None):
        if not has_capability(request.user, 'manage_appointments'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = self.get_object()
        if application.status not in [
            BurialApplication.ApplicationStatus.DOCUMENTS_COMPLETE,
            BurialApplication.ApplicationStatus.APPROVED,
            BurialApplication.ApplicationStatus.FOR_INTERVIEW,
        ]:
            return Response({'detail': 'Document review must be complete before scheduling an interview.'}, status=status.HTTP_400_BAD_REQUEST)

        serializer = InterviewScheduleSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        try:
            schedule = AppointmentScheduler.schedule(
                application=application,
                scheduled_date=serializer.validated_data['scheduled_date'],
                scheduled_time=serializer.validated_data['scheduled_time'],
                duration_minutes=serializer.validated_data.get('duration_minutes'),
                location=serializer.validated_data['location'],
                notes=serializer.validated_data.get('notes', ''),
                user=request.user,
            )
        except SchedulingError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        message = 'Interview scheduled.'

        if application.status != BurialApplication.ApplicationStatus.FOR_INTERVIEW:
            success, message = ApplicationWorkflowEngine.transition(
                application,
                BurialApplication.ApplicationStatus.FOR_INTERVIEW,
                changed_by=request.user,
                reason='Interview scheduled.',
            )
            if not success:
                return Response({'detail': message}, status=status.HTTP_400_BAD_REQUEST)
        NotificationEngine.send_status_notification(application, application.status)
        return Response({'detail': message, 'schedule_id': schedule.id, 'status': application.status})

    @action(detail=True, methods=['get'], url_path='available-appointment-slots')
    def available_appointment_slots(self, request, pk=None):
        if not has_capability(request.user, 'manage_appointments'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        application = self.get_object()
        if not application.document_completeness['ready_for_further_processing']:
            return Response({'detail': 'Documents must be complete before viewing appointment slots.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            start_date = date.fromisoformat(request.query_params.get('start_date', timezone.localdate().isoformat()))
            days = min(max(int(request.query_params.get('days', 14)), 1), 60)
            config = AppointmentScheduler.configuration()
            slots = AppointmentScheduler.available_slots(
                start_date, days, config=config, first_day_only=request.query_params.get('first_day_only') == '1',
            )
        except (ValueError, SchedulingError) as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'slots': slots, 'configuration': {
            'opening_time': config['opening_time'].strftime('%H:%M') if config['opening_time'] else None,
            'closing_time': config['closing_time'].strftime('%H:%M') if config['closing_time'] else None,
            'duration_minutes': config['duration_minutes'],
            'slot_interval_minutes': config['slot_interval_minutes'],
            'maximum_simultaneous': config['maximum_simultaneous'],
            'working_days': sorted(config['working_days']),
            'lunch_start': '12:00', 'lunch_end': '13:00',
        }})

    @action(detail=True, methods=['post'], url_path='auto-schedule-next')
    def auto_schedule_next(self, request, pk=None):
        if not has_capability(request.user, 'manage_appointments'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        application = self.get_object()
        payload = AutoInterviewInputSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        if application.status not in ('documents_complete', 'approved', 'for_interview'):
            return Response({'detail': 'Document review must be complete before scheduling an interview.'}, status=400)
        if not application.document_completeness['ready_for_further_processing']:
            return Response({'detail': 'All required documents must be complete before scheduling.'}, status=400)
        try:
            slots = AppointmentScheduler.available_slots(timezone.localdate(), 60, first_day_only=True)
            if not slots:
                raise SchedulingError('No available appointment slot was found in the configured range.')
            slot = slots[0]
            appointment = AppointmentScheduler.schedule(
                application, date.fromisoformat(slot['date']),
                datetime.strptime(slot['time'], '%H:%M').time(),
                payload.validated_data['location'], request.user,
                payload.validated_data['notes'], slot['duration_minutes'],
            )
        except SchedulingError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'detail': 'Next available appointment scheduled.', 'appointment': InterviewScheduleSerializer(appointment).data})

    @action(detail=True, methods=['post'], url_path='schedule-burial')
    @transaction.atomic
    def schedule_burial(self, request, pk=None):
        if not has_capability(request.user, 'manage_appointments'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        application = BurialApplication.objects.select_for_update().get(pk=self.get_object().pk)
        if application.status != BurialApplication.ApplicationStatus.FOR_INTERVIEW:
            return Response({'detail': 'Application must be in interview stage before burial scheduling.'}, status=status.HTTP_400_BAD_REQUEST)

        payload = BurialScheduleInputSerializer(data=request.data, context={'application': application})
        payload.is_valid(raise_exception=True)

        success, message = ApplicationWorkflowEngine.transition(
            application,
            BurialApplication.ApplicationStatus.SCHEDULED,
            changed_by=request.user,
            reason='Burial scheduled by mayor.',
        )
        if not success:
            raise ValidationError({'detail': message})
        for field, value in payload.validated_data.items():
            setattr(application, field, value)
        application.save(update_fields=['burial_date', 'burial_time', 'burial_location', 'updated_at'])
        NotificationEngine.send_status_notification(application, application.status)
        return Response({'detail': message})


class BurialDocumentViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = BurialDocument.objects.select_related('cause_review__verified_by').order_by('-uploaded_at')
    serializer_class = BurialDocumentSerializer
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [permissions.IsAuthenticated]

    def finalize_response(self, request, response, *args, **kwargs):
        from api.shared.office_audit import private_response
        return private_response(super().finalize_response(request, response, *args, **kwargs))

    def get_queryset(self):
        user = self.request.user
        if is_mayor(user):
            return super().get_queryset()
        return self.queryset.filter(application__submitted_by=user)

    @action(detail=True, methods=['post'])
    def review(self, request, pk=None):
        if not has_capability(request.user, 'review_documents') or not is_mayor(request.user):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        document = self.get_object()
        review_status = request.data.get('verification_status')
        allowed = {
            BurialDocument.VerificationStatus.COMPLETE,
            BurialDocument.VerificationStatus.NEEDS_CORRECTION,
        }
        if review_status not in allowed:
            return Response(
                {'verification_status': 'Choose complete or needs_correction.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        document.verification_status = review_status
        document.verification_note = request.data.get('verification_remarks', request.data.get('verification_note', '')).strip()
        document.verified = review_status == BurialDocument.VerificationStatus.COMPLETE
        document.verified_by = request.user
        document.verified_at = timezone.now()
        document.save(update_fields=[
            'verification_status', 'verification_note', 'verified', 'verified_by', 'verified_at'
        ])
        return Response({
            'document': self.get_serializer(document).data,
            'document_completeness': document.application.document_completeness,
        })

    @action(detail=True, methods=['post'], url_path='scan-cause-of-death')
    def scan_cause_of_death(self, request, pk=None):
        return self._record_cause(request, scan=True)

    @action(detail=True, methods=['post'], url_path='confirm-cause-of-death')
    def confirm_cause_of_death(self, request, pk=None):
        return self._record_cause(request, scan=False)

    def _record_cause(self, request, *, scan):
        if not is_mayor(request.user) or not has_capability(request.user, 'review_documents'):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        from .cause_of_death import ScanInput, CauseInput, update_cause
        from api.shared.office_audit import private_response
        document = self.get_object()
        payload = (ScanInput if scan else CauseInput)(data=request.data)
        payload.is_valid(raise_exception=True)
        document = update_cause(document.pk, payload.validated_data, request.user, scan=scan)
        return private_response(Response({'document': self.get_serializer(document).data}))

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        document = self.get_object()
        if not document.document_file:
            return Response({'detail': 'Document file not found.'}, status=status.HTTP_404_NOT_FOUND)
        return FileResponse(
            document.document_file.open('rb'),
            as_attachment=False,
            filename=document.file_name.rsplit('/', 1)[-1],
        )


class InterviewScheduleViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = InterviewSchedule.objects.all().order_by('-scheduled_date')
    serializer_class = InterviewScheduleSerializer
    authentication_classes = [authentication.TokenAuthentication]
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if is_mayor(user):
            return super().get_queryset()
        if get_user_role(user) == 'staff':
            return self.queryset.filter(application__status__in=['scheduled', 'completed'])
        return self.queryset.filter(application__submitted_by=user)

    @action(detail=True, methods=['post'])
    def reschedule(self, request, pk=None):
        if not has_capability(request.user, 'manage_appointments') or not is_mayor(request.user):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        appointment = self.get_object()
        serializer = InterviewScheduleSerializer(appointment, data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        try:
            appointment = AppointmentScheduler.reschedule(
                appointment, serializer.validated_data['scheduled_date'],
                serializer.validated_data['scheduled_time'], serializer.validated_data['location'],
                request.user, serializer.validated_data.get('notes', ''),
                serializer.validated_data.get('duration_minutes'),
            )
        except SchedulingError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'detail': 'Appointment rescheduled.', 'appointment': self.get_serializer(appointment).data})

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        if not has_capability(request.user, 'manage_appointments') or not is_mayor(request.user):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        appointment = self.get_object()
        if appointment.status != 'scheduled':
            return Response({'detail': 'Only a scheduled appointment can be cancelled.'}, status=status.HTTP_400_BAD_REQUEST)
        reason = request.data.get('reason', '').strip()
        appointment.status = 'cancelled'
        appointment.cancelled_at = timezone.now()
        appointment.cancellation_reason = reason
        appointment.save(update_fields=['status', 'cancelled_at', 'cancellation_reason', 'updated_at'])
        application = appointment.application
        old_status = application.status
        if application.status == BurialApplication.ApplicationStatus.FOR_INTERVIEW:
            application.status = BurialApplication.ApplicationStatus.DOCUMENTS_COMPLETE
            application.save(update_fields=['status', 'updated_at'])
        from api.models import StatusAuditLog
        StatusAuditLog.objects.create(application=application, old_status=old_status, new_status=application.status, changed_by=request.user, reason=f'Appointment cancelled. {reason}'.strip())
        return Response({'detail': 'Appointment cancelled. The slot is available again.', 'appointment': self.get_serializer(appointment).data})
