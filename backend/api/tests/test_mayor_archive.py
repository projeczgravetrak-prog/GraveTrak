from datetime import timedelta
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase, APIClient
from api.models import BurialApplication, BurialRecord, BurialVerificationEvent, BurialPlot, ColumbariumSlot, CitizenRequest, InterviewSchedule, MayorRecordArchive, UserProfile, Notification, SmsOutbox, EmailOutbox, OfficeAuditEvent, StatusAuditLog


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False)
class MayorArchiveTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.mayor = User.objects.create_user('archive-mayor', first_name='Office', last_name='Reviewer')
        self.owner = User.objects.create_user('archive-owner')
        self.staff = User.objects.create_user('archive-staff')
        self.planner = User.objects.create_user('archive-planner')
        for user, role in [(self.mayor, 'mayor'), (self.owner, 'user'), (self.staff, 'staff'), (self.planner, 'planning')]:
            UserProfile.objects.create(user=user, role=role)
        self.token = Token.objects.create(user=self.mayor)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        self.url = '/api/mayor-record-archives/'
        self.app = self.application('completed')
        self.slot = ColumbariumSlot.objects.create(id='ARCHIVE-NICHE', section='Section A', floor=1, col=9998,
                                                  status='occupied', name=self.app.deceased_name)
        self.burial = BurialRecord.objects.create(application=self.app, niche=self.slot, verification='confirmed',
            actual_burial_date=timezone.localdate()-timedelta(days=1), verified_by=self.staff, verified_at=timezone.now())

    def application(self, status, suffix=''):
        return BurialApplication.objects.create(application_id=f'ARCHIVE-{status}-{suffix}',
            deceased_name='Historical Person', deceased_date_of_death=timezone.localdate()-timedelta(days=10),
            applicant_name='Owner', submitted_by=self.owner, status=status)

    def snapshot(self):
        return {model._meta.label: list(model.objects.order_by('pk').values()) for model in (
            BurialApplication, CitizenRequest, InterviewSchedule, BurialRecord, BurialVerificationEvent,
            BurialPlot, ColumbariumSlot, Notification, EmailOutbox, SmsOutbox, StatusAuditLog)}

    def archive(self, kind='application', ids=None, **extra):
        return self.client.post(self.url, {'kind': kind, 'ids': ids or [self.app.pk], **extra}, format='json')

    def test_completed_application_archives_and_restores_without_any_business_change_or_sms(self):
        before = self.snapshot()
        with patch('api.shared.notifications.NotificationService.create') as notify, patch('api.shared.sms_provider.UniSmsProvider.send') as send:
            response = self.archive(reason='Completed file')
            self.assertEqual(response.status_code, 200, response.data)
            row = MayorRecordArchive.objects.get(application=self.app)
            self.assertEqual((row.archived_by_id, row.archived_by_name), (self.mayor.pk, 'Office Reviewer'))
            self.assertEqual(response.data[0]['record']['status'], 'completed')
            self.assertEqual(self.snapshot(), before)
            listed = self.client.get(self.url)
            self.assertEqual(len(listed.data), 1)
            self.assertIn('no-store', listed['Cache-Control'])
            result = self.client.post(f'{self.url}{row.pk}/restore/', {}, format='json')
            self.assertEqual(result.status_code, 200, result.data)
            self.assertIsNotNone(result.data['restored_at'])
            self.assertEqual(self.client.get(self.url).data, [])
            self.assertEqual(self.snapshot(), before)
            notify.assert_not_called(); send.assert_not_called()
        self.assertEqual(OfficeAuditEvent.objects.filter(office='mayor', resource='mayor-record-archives').count(), 2)

    def test_active_application_statuses_cannot_be_archived_even_in_a_mixed_batch(self):
        for status in ('pending_review', 'action_required', 'documents_complete', 'approved', 'for_interview', 'scheduled', 'slot_assigned'):
            app = self.application(status)
            if status == 'for_interview':
                InterviewSchedule.objects.create(application=app, scheduled_date=timezone.localdate()+timedelta(days=1),
                                                 scheduled_time='10:00', location='Office')
            before = self.snapshot()
            result = self.archive(ids=[self.app.pk, app.pk])
            self.assertEqual(result.status_code, 400, result.data)
            self.assertEqual(MayorRecordArchive.objects.count(), 0)
            self.assertEqual(self.snapshot(), before)
        self.assertFalse(OfficeAuditEvent.objects.filter(resource='mayor-record-archives').exists())

    def test_cancelled_and_rejected_applications_are_eligible(self):
        apps = [self.application('cancelled'), self.application('rejected')]
        before = self.snapshot()
        result = self.archive(ids=[app.pk for app in apps])
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(len(result.data), 2)
        self.assertEqual(self.snapshot(), before)

    def test_only_closed_transfer_requests_can_be_archived_and_owner_history_remains(self):
        open_request = CitizenRequest.objects.create(submitted_by=self.owner, application=self.app, kind='transfer', message='Open request')
        support = CitizenRequest.objects.create(submitted_by=self.owner, kind='support', status='resolved', message='Closed support')
        for record in (open_request, support):
            self.assertEqual(self.archive('transfer', [record.pk]).status_code, 400)
        closed = CitizenRequest.objects.create(submitted_by=self.owner, application=self.app, kind='transfer',
            status='resolved', message='Closed transfer', reply='Office replied', responded_by=self.mayor, responded_at=timezone.now())
        cancelled = CitizenRequest.objects.create(submitted_by=self.owner, application=self.app, kind='transfer',
            status='cancelled', message='Cancelled transfer', cancellation_reason='Withdrawn')
        before = self.snapshot()
        response = self.archive('transfer', [closed.pk, cancelled.pk])
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual({row['record']['status'] for row in response.data}, {'resolved', 'cancelled'})
        self.assertEqual(self.snapshot(), before)
        client = APIClient(); client.force_authenticate(self.owner)
        self.assertIn(closed.pk, [row['id'] for row in client.get('/api/citizen-requests/').data])

    def test_other_offices_and_citizens_cannot_access_or_mutate_mayor_archive(self):
        archive_id = self.archive().data[0]['id']
        for user in (self.staff, self.planner, self.owner):
            UserProfile.objects.filter(user=user).update(permissions=['manage_applications', 'manage_users'])
            client = APIClient(); client.force_authenticate(user)
            self.assertEqual(client.get(self.url).status_code, 403)
            self.assertEqual(client.post(self.url, {'kind': 'application', 'ids': [self.app.pk]}, format='json').status_code, 403)
            self.assertEqual(client.post(f'{self.url}{archive_id}/restore/', {}, format='json').status_code, 403)
        self.assertEqual(APIClient().get(self.url).status_code, 401)

    def test_invalid_ids_fail_atomically_and_client_cannot_spoof_attribution(self):
        self.assertEqual(self.archive(ids=[self.app.pk, 999999]).status_code, 404)
        self.assertFalse(MayorRecordArchive.objects.exists())
        for data in ({'kind': 'other', 'ids': [self.app.pk]}, {'kind': 'application', 'ids': []},
                     {'kind': 'application', 'ids': [-1]}, {'kind': 'application', 'ids': [self.app.pk]*101}):
            self.assertEqual(self.client.post(self.url, data, format='json').status_code, 400)
        result = self.archive(archived_by=self.owner.pk, archived_by_name='Spoofed', office='planning')
        self.assertEqual(result.status_code, 200)
        row = MayorRecordArchive.objects.get()
        self.assertEqual(row.archived_by_id, self.mayor.pk)
        self.assertEqual(row.archived_by_name, 'Office Reviewer')

    def test_retries_restore_and_rearchive_are_idempotent(self):
        response = self.archive(ids=[self.app.pk, self.app.pk], reason='Original')
        self.assertEqual(response.status_code, 200)
        first = response.data[0]
        response = self.archive(reason='Retry')
        self.assertEqual(response.data[0]['archived_at'], first['archived_at'])
        self.assertEqual(response.data[0]['reason'], 'Original')
        restore_url = f'{self.url}{first["id"]}/restore/'
        restored = self.client.post(restore_url, {}, format='json').data
        self.assertEqual(self.client.post(restore_url, {}, format='json').data['restored_at'], restored['restored_at'])
        response = self.archive(reason='Filed again')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(MayorRecordArchive.objects.count(), 1)
        self.assertIsNone(response.data[0]['restored_at'])

    def test_original_staff_citizen_views_and_reports_keep_archived_records(self):
        before = self.client.get('/api/reports/analytics/?period=overall').data['metrics']
        self.assertEqual(self.archive().status_code, 200)
        after = self.client.get('/api/reports/analytics/?period=overall').data['metrics']
        self.assertEqual(before, after)
        for user in (self.mayor, self.owner, self.staff):
            client = APIClient(); client.force_authenticate(user)
            rows = client.get('/api/burial-applications/').data
            self.assertIn(self.app.pk, [row['id'] for row in rows])
        row = MayorRecordArchive.objects.get()
        for method in ('patch', 'put', 'delete'):
            self.assertEqual(getattr(self.client, method)(f'{self.url}{row.pk}/', {}, format='json').status_code, 405)

    def test_existing_pending_reject_action_saves_a_closed_status_before_archive(self):
        app = self.application('pending_review', 'reject')
        self.assertEqual(self.archive(ids=[app.pk]).status_code, 400)
        response = self.client.post(f'/api/burial-applications/{app.pk}/reject/', {'reason': 'Duplicate test submission'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        app.refresh_from_db(); self.assertEqual(app.status, 'rejected')
        self.assertEqual(self.archive(ids=[app.pk]).status_code, 200)
