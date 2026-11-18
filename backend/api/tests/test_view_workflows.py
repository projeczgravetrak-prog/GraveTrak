"""API workflow regressions with generated records and memory-backed documents."""
from datetime import datetime, time, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from api.models import BurialApplication, BurialDocument, EmailOutbox, InterviewSchedule, Notification, SmsOutbox, SystemSettings, UserProfile


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False,
                   STORAGES={'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
                             'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'}})
class WorkflowAPIFixture(APITestCase):
    def setUp(self):
        self.mayor = get_user_model().objects.create_user('workflow-demo-mayor')
        self.owner = get_user_model().objects.create_user('workflow-demo-owner')
        self.staff = get_user_model().objects.create_user('workflow-demo-staff')
        for user, role in ((self.mayor, 'mayor'), (self.owner, 'user'), (self.staff, 'staff')):
            UserProfile.objects.create(user=user, role=role)
        self.day = timezone.localdate() + timedelta(days=7)
        while self.day.weekday() != 0:
            self.day += timedelta(days=1)
        self.app = BurialApplication.objects.create(application_id='WORKFLOW-DEMO',
            deceased_name='Fictitious Deceased', deceased_date_of_death=timezone.localdate(),
            applicant_name='Fictitious Applicant', applicant_relationship='other',
            applicant_contact_email='fixture@example.test', applicant_contact_phone='09123456789',
            applicant_address='Test address', submitted_by=self.owner, status='for_interview')
        for kind in BurialDocument.required_document_types():
            BurialDocument.objects.create(application=self.app, document_type=kind,
                document_file=SimpleUploadedFile(kind + '.pdf', b'%PDF fixture'), verification_status='complete')
        self.base = f'/api/burial-applications/{self.app.pk}/'
        self.client.force_authenticate(self.mayor)

    def snapshot(self):
        return {
            'application': BurialApplication.objects.values().get(pk=self.app.pk),
            'appointments': list(InterviewSchedule.objects.order_by('pk').values()),
            'audits': list(self.app.status_history.order_by('pk').values()),
            'notifications': list(Notification.objects.order_by('pk').values()),
            'email': list(EmailOutbox.objects.order_by('pk').values()),
            'sms': list(SmsOutbox.objects.order_by('pk').values()),
        }


class BurialScheduleAPITests(WorkflowAPIFixture):
    def payload(self, **changes):
        return {'burial_date': self.day.isoformat(), 'burial_time': '10:00',
                'burial_location': 'Demo Cemetery, Section A', **changes}

    def post(self, payload=None):
        return self.client.post(self.base + 'schedule-burial/',
                                self.payload() if payload is None else payload, format='json')

    def test_valid_schedule_persists_date_and_audit_without_confirming_burial(self):
        response = self.post()
        self.assertEqual(response.status_code, 200, response.data)
        self.app.refresh_from_db()
        self.assertEqual(self.app.status, 'scheduled')
        self.assertEqual(self.app.burial_date, self.day)
        self.assertEqual(self.app.burial_time, time(10))
        self.assertEqual(self.app.burial_location, self.payload()['burial_location'])
        self.assertIsNone(self.app.burial_executed_date)
        self.assertIsNone(self.app.completed_at)
        audit = self.app.status_history.get()
        self.assertEqual((audit.old_status, audit.new_status), ('for_interview', 'scheduled'))
        self.assertEqual(Notification.objects.get().notification_type, 'burial_scheduled')

    def test_missing_fields_are_rejected_without_writes(self):
        for field in self.payload():
            with self.subTest(field=field):
                payload = self.payload()
                del payload[field]
                before = self.snapshot()
                response = self.post(payload)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_invalid_dates_times_and_locations_are_validation_errors(self):
        for changes in ({'burial_date': '2026-02-31'}, {'burial_date': None},
                        {'burial_time': '25:00'}, {'burial_time': None},
                        {'burial_location': '   '}, {'burial_location': 'x' * 256}):
            with self.subTest(changes=changes):
                before = self.snapshot()
                response = self.post(self.payload(**changes))
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_past_burial_schedule_is_rejected_without_writes(self):
        before = self.snapshot()
        response = self.post(self.payload(burial_date=str(timezone.localdate() - timedelta(days=1))))
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_same_day_time_must_be_in_the_future(self):
        fixed_now = timezone.make_aware(datetime.combine(self.day, time(10)))
        with patch('django.utils.timezone.now', return_value=fixed_now):
            before = self.snapshot()
            rejected = self.post(self.payload(burial_time='09:55'))
            self.assertEqual(rejected.status_code, 400, rejected.data)
            self.assertEqual(self.snapshot(), before)
            accepted = self.post(self.payload(burial_time='10:05'))
            self.assertEqual(accepted.status_code, 200, accepted.data)

    def test_date_before_death_is_rejected_without_writes(self):
        BurialApplication.objects.filter(pk=self.app.pk).update(deceased_date_of_death=self.day + timedelta(days=1))
        before = self.snapshot()
        response = self.post()
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_wrong_application_stage_is_rejected_without_writes(self):
        for state in ('pending_review', 'completed', 'cancelled'):
            with self.subTest(state=state):
                BurialApplication.objects.filter(pk=self.app.pk).update(status=state)
                before = self.snapshot()
                response = self.post()
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_citizen_staff_and_anonymous_cannot_schedule_burial(self):
        before = self.snapshot()
        for actor, expected in ((self.owner, 403), (self.staff, 403), (None, 401)):
            with self.subTest(actor=actor):
                self.client.force_authenticate(actor)
                response = self.post()
                self.assertEqual(response.status_code, expected, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_rejected_workflow_transition_does_not_save_schedule_or_notify(self):
        before = self.snapshot()
        with patch('api.offices.mayor.views.ApplicationWorkflowEngine.transition', return_value=(False, 'Fixture conflict')):
            response = self.post()
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_notification_failure_rolls_back_schedule_status_and_audit(self):
        before = self.snapshot()
        with patch('api.offices.mayor.views.NotificationEngine.send_status_notification', side_effect=RuntimeError('Fixture failure')):
            with self.assertRaises(RuntimeError):
                self.post()
        self.assertEqual(self.snapshot(), before)

    def test_repeated_schedule_does_not_create_duplicate_events(self):
        self.assertEqual(self.post().status_code, 200)
        before = self.snapshot()
        response = self.post()
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)


class AutomaticInterviewAPITests(WorkflowAPIFixture):
    def setUp(self):
        super().setUp()
        BurialApplication.objects.filter(pk=self.app.pk).update(status='documents_complete')
        for key, value in (('working_days', '0,1,2,3,4,5'), ('maximum_simultaneous', '1')):
            SystemSettings.objects.update_or_create(setting_key='appointment_' + key,
                                                    defaults={'setting_value': value})
        self.url = self.base + 'auto-schedule-next/'
        self.payload = {'location': 'Demo CMO Office', 'notes': 'Demo interview'}

    def test_earliest_available_slot_is_booked_without_overlapping_existing_interview(self):
        other = BurialApplication.objects.create(application_id='AUTO-DEMO-OTHER',
            deceased_name='Other Fixture', deceased_date_of_death=timezone.localdate(), applicant_name='Other')
        InterviewSchedule.objects.create(application=other, scheduled_date=self.day,
            scheduled_time=time(8), duration_minutes=5, location='Demo CMO Office')
        with patch('api.offices.mayor.views.timezone.localdate', return_value=self.day):
            response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        appointment = InterviewSchedule.objects.get(application=self.app)
        self.assertEqual((appointment.scheduled_date, appointment.scheduled_time), (self.day, time(8, 5)))
        self.assertEqual(appointment.duration_minutes, 5)
        self.assertEqual(appointment.location, self.payload['location'])
        self.app.refresh_from_db()
        self.assertEqual(self.app.status, 'for_interview')
        self.assertEqual(self.app.status_history.count(), 1)
        self.assertEqual(Notification.objects.get(application=self.app).notification_type, 'interview_scheduled')

    def test_no_available_days_returns_400_without_writes(self):
        SystemSettings.objects.filter(setting_key='appointment_working_days').update(setting_value='')
        before = self.snapshot()
        response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_missing_or_blank_location_is_rejected_before_slot_search(self):
        for payload in ({}, {'location': ''}, {'location': ' '}, {'location': 'x' * 256}):
            with self.subTest(payload=payload):
                before = self.snapshot()
                with patch('api.offices.mayor.views.AppointmentScheduler.available_slots', return_value=[]) as slots:
                    response = self.client.post(self.url, payload, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                slots.assert_not_called()
                self.assertEqual(self.snapshot(), before)

    def test_incomplete_documents_are_rejected_before_slot_search(self):
        self.app.documents.first().delete()
        before = self.snapshot()
        with patch('api.offices.mayor.views.AppointmentScheduler.available_slots', return_value=[]) as slots:
            response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        slots.assert_not_called()
        self.assertEqual(self.snapshot(), before)

    def test_wrong_application_status_is_rejected_without_slot_search(self):
        for state in ('pending_review', 'completed', 'cancelled'):
            with self.subTest(state=state):
                BurialApplication.objects.filter(pk=self.app.pk).update(status=state)
                before = self.snapshot()
                with patch('api.offices.mayor.views.AppointmentScheduler.available_slots', return_value=[]) as slots:
                    response = self.client.post(self.url, self.payload, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                slots.assert_not_called()
                self.assertEqual(self.snapshot(), before)

    def test_citizen_and_anonymous_cannot_auto_schedule(self):
        before = self.snapshot()
        for actor, expected in ((self.owner, 403), (None, 401)):
            with self.subTest(actor=actor):
                self.client.force_authenticate(actor)
                response = self.client.post(self.url, self.payload, format='json')
                self.assertEqual(response.status_code, expected, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_slot_lost_to_another_booking_is_reported_without_partial_changes(self):
        other = BurialApplication.objects.create(application_id='AUTO-DEMO-CONFLICT',
            deceased_name='Other Fixture', deceased_date_of_death=timezone.localdate(), applicant_name='Other')
        InterviewSchedule.objects.create(application=other, scheduled_date=self.day,
            scheduled_time=time(10), duration_minutes=5, location='Demo CMO Office')
        before = self.snapshot()
        stale_slots = [{'date': str(self.day), 'time': '10:00', 'duration_minutes': 5}]
        with patch('api.offices.mayor.views.AppointmentScheduler.available_slots', return_value=stale_slots):
            response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)
