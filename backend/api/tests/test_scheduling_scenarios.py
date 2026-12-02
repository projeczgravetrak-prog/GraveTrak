"""Scheduling scenarios with generated accounts/documents in the test database."""
from datetime import time, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from api.offices.mayor.appointment_scheduler import AppointmentScheduler, SchedulingError
from api.models import BurialApplication, BurialDocument, InterviewSchedule, Notification, SmsOutbox, SystemSettings, UserProfile


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False,
                   STORAGES={'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
                             'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'}})
class SchedulingScenarioTests(APITestCase):
    def setUp(self):
        self.mayor = get_user_model().objects.create_user('scheduler-demo-mayor')
        self.owner = get_user_model().objects.create_user('scheduler-demo-citizen')
        UserProfile.objects.create(user=self.mayor, role='mayor')
        UserProfile.objects.create(user=self.owner, role='user', contact_number='09123456789')
        for key, value in (('working_days', '0,1,2,3,4,5'), ('maximum_simultaneous', '1')):
            SystemSettings.objects.update_or_create(
                setting_key='appointment_' + key, defaults={'setting_value': value})
        self.day = timezone.localdate() + timedelta(days=7)
        while self.day.weekday() != 0:
            self.day += timedelta(days=1)
        self.application = self.make_application('MAIN')
        self.client.force_authenticate(self.mayor)
        self.base = f'/api/burial-applications/{self.application.pk}/'

    def make_application(self, suffix):
        application = BurialApplication.objects.create(
            application_id='SCHEDULE-DEMO-' + suffix, deceased_name='Demo Deceased',
            deceased_date_of_death=timezone.localdate(), applicant_name='Demo Applicant',
            applicant_relationship='other', applicant_contact_email='demo@example.test',
            applicant_contact_phone='09123456789', applicant_address='Fictitious test address',
            submitted_by=self.owner, status='documents_complete')
        for kind in BurialDocument.required_document_types():
            BurialDocument.objects.create(
                application=application, document_type=kind,
                document_file=SimpleUploadedFile(kind + '.pdf', b'%PDF test fixture'),
                verification_status='complete')
        return application

    def payload(self, scheduled_time='10:00', **changes):
        return {'scheduled_date': self.day.isoformat(), 'scheduled_time': scheduled_time,
                'duration_minutes': 30, 'location': 'Demo CMO Office', 'notes': '', **changes}

    def schedule(self, scheduled_time='10:00', application=None):
        application = application or self.application
        return self.client.post(f'/api/burial-applications/{application.pk}/schedule-interview/',
                                self.payload(scheduled_time), format='json')

    def assert_no_schedule_changes(self, expected_status='documents_complete'):
        self.application.refresh_from_db()
        self.assertEqual(self.application.status, expected_status)
        self.assertFalse(InterviewSchedule.objects.filter(application=self.application).exists())
        self.assertFalse(self.application.status_history.exists())
        self.assertFalse(Notification.objects.filter(application=self.application).exists())
        self.assertFalse(SmsOutbox.objects.filter(application=self.application).exists())

    def test_before_opening_is_rejected_without_side_effects(self):
        response = self.schedule('07:55')
        self.assertEqual(response.status_code, 400, response.data)
        self.assert_no_schedule_changes()

    def test_after_closing_is_rejected_without_side_effects(self):
        response = self.schedule('17:00')
        self.assertEqual(response.status_code, 400, response.data)
        self.assert_no_schedule_changes()

    def test_configured_closed_weekday_cannot_be_booked(self):
        SystemSettings.objects.filter(setting_key='appointment_working_days').update(setting_value='1,2,3,4,5')
        response = self.schedule()
        self.assertEqual(response.status_code, 400, response.data)
        self.assert_no_schedule_changes()

    def test_opening_and_last_slot_use_fixed_five_minute_duration(self):
        for index, scheduled_time in enumerate(('08:00', '16:55')):
            with self.subTest(scheduled_time=scheduled_time):
                application = self.application if index == 0 else self.make_application('LAST')
                response = self.schedule(scheduled_time, application)
                self.assertEqual(response.status_code, 200, response.data)
                appointment = InterviewSchedule.objects.get(application=application)
                self.assertEqual(appointment.duration_minutes, 5)
                self.assertEqual(appointment.scheduled_time.strftime('%H:%M'), scheduled_time)
                application.refresh_from_db()
                self.assertEqual(application.status, 'for_interview')
                self.assertIsNone(application.approved_at)

    def test_interval_validator_rejects_missing_or_nonpositive_duration(self):
        for duration in (None, 0, -1):
            with self.subTest(duration=duration), self.assertRaises(SchedulingError):
                AppointmentScheduler.validate_interval(self.day, time(10), duration)
        self.assert_no_schedule_changes()

    def test_active_appointment_cannot_be_replaced_through_schedule(self):
        first = self.schedule()
        self.assertEqual(first.status_code, 200, first.data)
        notifications = Notification.objects.count()
        response = self.schedule('11:00')
        self.assertEqual(response.status_code, 400, response.data)
        appointment = InterviewSchedule.objects.get(application=self.application)
        self.assertEqual(appointment.pk, first.data['schedule_id'])
        self.assertEqual(appointment.scheduled_time, time(10))
        self.assertEqual(Notification.objects.count(), notifications)

    def test_cancelled_appointment_is_reused_with_cancellation_cleared(self):
        first = self.schedule()
        self.assertEqual(first.status_code, 200, first.data)
        appointment_id = first.data['schedule_id']
        cancelled = self.client.post(f'/api/interview-schedules/{appointment_id}/cancel/',
                                     {'reason': 'Demo cancellation'}, format='json')
        self.assertEqual(cancelled.status_code, 200, cancelled.data)
        notifications = Notification.objects.count()
        response = self.schedule('11:00')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['schedule_id'], appointment_id)
        appointment = InterviewSchedule.objects.get(application=self.application)
        self.assertEqual(appointment.status, 'scheduled')
        self.assertEqual(appointment.scheduled_time, time(11))
        self.assertIsNone(appointment.cancelled_at)
        self.assertEqual(appointment.cancellation_reason, '')
        self.assertEqual(Notification.objects.count(), notifications + 1)

    def test_notification_failure_rolls_back_new_schedule(self):
        with patch('api.shared.notifications.NotificationService.interview', side_effect=RuntimeError('Fixture failure')):
            with self.assertRaises(RuntimeError):
                self.schedule()
        self.assert_no_schedule_changes()

    def test_available_slots_exclude_lunch_and_existing_booking_without_writes(self):
        other = self.make_application('BOOKED')
        InterviewSchedule.objects.create(application=other, scheduled_date=self.day,
            scheduled_time=time(10), duration_minutes=5, location='Demo CMO Office')
        response = self.client.get(self.base + 'available-appointment-slots/',
                                   {'start_date': self.day.isoformat(), 'days': 1})
        self.assertEqual(response.status_code, 200, response.data)
        slots = response.data['slots']
        times = {slot['time'] for slot in slots}
        self.assertEqual(len(slots), 95)
        self.assertTrue({'08:00', '11:55', '13:00', '16:55'}.issubset(times))
        self.assertNotIn('10:00', times)
        self.assertNotIn('17:00', times)
        self.assertFalse(any(value.startswith('12:') for value in times))
        self.assertTrue(all(slot['duration_minutes'] == 5 for slot in slots))
        self.assertEqual(InterviewSchedule.objects.count(), 1)
        self.assert_no_schedule_changes()

    def test_next_available_uses_one_calendar_read_for_the_entire_window(self):
        other = self.make_application('FIRST-SLOT-BOOKED')
        InterviewSchedule.objects.create(
            application=other, scheduled_date=self.day, scheduled_time=time(8),
            duration_minutes=5, location='Demo CMO Office',
        )
        with self.assertNumQueries(2):
            first_day = AppointmentScheduler.available_slots(self.day, 8, first_day_only=True)
        with self.assertNumQueries(2):
            full_window = AppointmentScheduler.available_slots(self.day, 8)
        self.assertEqual(first_day, [slot for slot in full_window if slot['date'] == self.day.isoformat()])
        self.assertEqual(first_day[0]['time'], '08:05')
        self.assertEqual(len(first_day), 95)

    def test_available_slots_skip_sunday(self):
        sunday = self.day + timedelta(days=6)
        response = self.client.get(self.base + 'available-appointment-slots/',
                                   {'start_date': sunday.isoformat(), 'days': 2})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(len(response.data['slots']), 96)
        self.assertEqual({slot['date'] for slot in response.data['slots']},
                         {(sunday + timedelta(days=1)).isoformat()})
        self.assert_no_schedule_changes()

    def test_capacity_counts_active_appointments_and_legacy_missing_duration(self):
        SystemSettings.objects.filter(setting_key='appointment_maximum_simultaneous').update(setting_value='2')
        for suffix, status, duration in (('ACTIVE', 'scheduled', None), ('CANCELLED', 'cancelled', 5)):
            InterviewSchedule.objects.create(application=self.make_application(suffix),
                scheduled_date=self.day, scheduled_time=time(10), duration_minutes=duration,
                location='Demo CMO Office', status=status)
        start, end = AppointmentScheduler.validate_interval(self.day, time(10), 5)
        self.assertEqual(end - start, timedelta(minutes=5))
        InterviewSchedule.objects.create(application=self.make_application('FULL'),
            scheduled_date=self.day, scheduled_time=time(10), duration_minutes=5, location='Demo CMO Office')
        with self.assertRaises(SchedulingError):
            AppointmentScheduler.validate_interval(self.day, time(10), 5)
        self.assert_no_schedule_changes()

    def test_available_slots_reject_invalid_date_or_day_count(self):
        for query in ({'start_date': 'not-a-date'}, {'days': 'invalid'}):
            with self.subTest(query=query):
                response = self.client.get(self.base + 'available-appointment-slots/', query)
                self.assertEqual(response.status_code, 400, response.data)
        self.assert_no_schedule_changes()

    def test_available_slots_require_complete_documents(self):
        self.application.documents.filter(pk=self.application.documents.first().pk).update(verification_status='pending_review')
        response = self.client.get(self.base + 'available-appointment-slots/')
        self.assertEqual(response.status_code, 400, response.data)
        self.assert_no_schedule_changes()

    def test_citizen_cannot_read_office_booking_slots(self):
        self.client.force_authenticate(self.owner)
        response = self.client.get(self.base + 'available-appointment-slots/')
        self.assertEqual(response.status_code, 403, response.data)
        self.assert_no_schedule_changes()

    def test_failed_reschedule_preserves_original_booking_and_notifications(self):
        first = self.schedule('11:00')
        self.assertEqual(first.status_code, 200, first.data)
        InterviewSchedule.objects.create(application=self.make_application('CONFLICT'),
            scheduled_date=self.day, scheduled_time=time(10), duration_minutes=5, location='Demo CMO Office')
        notifications = Notification.objects.count()
        response = self.client.post(f'/api/interview-schedules/{first.data["schedule_id"]}/reschedule/',
                                     self.payload('10:00'), format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(InterviewSchedule.objects.get(pk=first.data['schedule_id']).scheduled_time, time(11))
        self.assertEqual(Notification.objects.count(), notifications)

    def test_notes_only_reschedule_does_not_conflict_with_itself_or_renotify(self):
        first = self.schedule()
        self.assertEqual(first.status_code, 200, first.data)
        notifications = Notification.objects.count()
        response = self.client.post(f'/api/interview-schedules/{first.data["schedule_id"]}/reschedule/',
                                     self.payload(notes='Updated fixture note'), format='json')
        self.assertEqual(response.status_code, 200, response.data)
        appointment = InterviewSchedule.objects.get(pk=first.data['schedule_id'])
        self.assertEqual(appointment.notes, 'Updated fixture note')
        self.assertEqual(appointment.duration_minutes, 5)
        self.assertEqual(Notification.objects.count(), notifications)

    def test_service_rolls_back_schedule_for_disallowed_workflow_transition(self):
        BurialApplication.objects.filter(pk=self.application.pk).update(status='pending_review')
        with self.assertRaises(SchedulingError):
            AppointmentScheduler.schedule(self.application, self.day, time(10), 'Demo CMO Office', self.mayor)
        self.assert_no_schedule_changes(expected_status='pending_review')
