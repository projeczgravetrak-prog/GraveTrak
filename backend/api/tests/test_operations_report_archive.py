from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from api.models import OfficeAuditEvent, OperationsReport, UserProfile


class OperationsReportArchiveTests(APITestCase):
    def setUp(self):
        self.accounts = {}
        for name, role in [('author', 'staff'), ('colleague', 'staff'), ('mayor', 'mayor'),
                           ('planning', 'planning'), ('citizen', 'user')]:
            user = get_user_model().objects.create_user(f'report-archive-{name}')
            UserProfile.objects.create(user=user, role=role)
            self.accounts[name] = user
        self.report = OperationsReport.objects.create(submitted_by=self.accounts['author'],
            title='Archive fixture', period_from=timezone.localdate(), period_to=timezone.localdate(),
            notes='Original submission notes.', snapshot={'metrics': {'burials': 3}, 'records': [{'id': 'FIXTURE'}]})
        self.url = f'/api/operations-reports/{self.report.pk}/'
        self.client.force_authenticate(self.accounts['author'])

    def business_values(self):
        row = OperationsReport.objects.values().get(pk=self.report.pk)
        for key in ('archived_at', 'archived_by_id', 'archive_reason', 'restored_at', 'restored_by_id'):
            row.pop(key)
        return row

    def test_archive_and_restore_preserve_submission_and_export_snapshot(self):
        before = self.business_values()
        response = self.client.post(self.url + 'archive/', {'reason': 'Finished filing.'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['is_archived'])
        self.assertEqual(response.data['status'], 'pending')
        self.assertEqual(response.data['archive_reason'], 'Finished filing.')
        self.assertEqual(response.data['archived_by_name'], self.accounts['author'].username)
        self.assertIsNotNone(response.data['archived_at'])
        self.assertEqual(self.business_values(), before)
        listed = self.client.get('/api/operations-reports/').data
        self.assertEqual(len(listed), 1)
        self.assertTrue(listed[0]['is_archived'])
        self.assertEqual(listed[0]['snapshot'], before['snapshot'])
        restored = self.client.post(self.url + 'restore/')
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertFalse(restored.data['is_archived'])
        self.assertIsNotNone(restored.data['restored_at'])
        self.assertEqual(restored.data['restored_by_name'], self.accounts['author'].username)
        self.assertEqual(self.business_values(), before)

    def test_mayor_can_acknowledge_an_archived_report_then_staff_restores_to_acknowledged(self):
        self.assertEqual(self.client.post(self.url + 'archive/').status_code, 200)
        self.client.force_authenticate(self.accounts['mayor'])
        listed = self.client.get('/api/operations-reports/').data
        self.assertEqual(listed[0]['id'], self.report.pk)
        self.assertEqual(listed[0]['status'], 'pending')
        acknowledged = self.client.post(self.url + 'acknowledge/')
        self.assertEqual(acknowledged.status_code, 200, acknowledged.data)
        self.assertTrue(acknowledged.data['is_archived'])
        self.assertEqual(acknowledged.data['status'], 'acknowledged')
        self.client.force_authenticate(self.accounts['author'])
        restored = self.client.post(self.url + 'restore/')
        self.assertFalse(restored.data['is_archived'])
        self.assertEqual(restored.data['status'], 'acknowledged')
        self.assertEqual(restored.data['acknowledged_at'], acknowledged.data['acknowledged_at'])
        self.assertEqual(restored.data['snapshot'], self.report.snapshot)

    def test_archive_and_restore_retries_are_idempotent_and_report_can_be_archived_again(self):
        first = self.client.post(self.url + 'archive/', {'reason': 'Original reason.'}, format='json').data
        repeat = self.client.post(self.url + 'archive/', {'reason': 'Retry reason.'}, format='json').data
        self.assertEqual(repeat['archived_at'], first['archived_at'])
        self.assertEqual(repeat['archive_reason'], 'Original reason.')
        restored = self.client.post(self.url + 'restore/').data
        repeated_restore = self.client.post(self.url + 'restore/').data
        self.assertEqual(restored['restored_at'], repeated_restore['restored_at'])
        archived = self.client.post(self.url + 'archive/', {'reason': 'File again.'}, format='json').data
        self.assertTrue(archived['is_archived'])
        self.assertIsNone(archived['restored_at'])
        self.assertIsNone(archived['restored_by_name'])
        self.assertEqual(archived['archive_reason'], 'File again.')

    def test_acknowledged_reports_can_be_archived_without_losing_acknowledgement(self):
        self.report.acknowledged_by = self.accounts['mayor']
        self.report.acknowledged_at = timezone.now()
        self.report.save()
        before = self.business_values()
        archived = self.client.post(self.url + 'archive/').data
        self.assertEqual(archived['status'], 'acknowledged')
        self.assertTrue(archived['is_archived'])
        self.assertEqual(self.business_values(), before)

    def test_other_accounts_cannot_archive_or_restore_the_submitters_report(self):
        before = list(OperationsReport.objects.values())
        for account, expected in [('colleague', 404), ('mayor', 403), ('planning', 403), ('citizen', 403)]:
            self.client.force_authenticate(self.accounts[account])
            for action in ('archive', 'restore'):
                response = self.client.post(self.url + action + '/')
                self.assertEqual(response.status_code, expected, (account, action, response.data))
        self.client.force_authenticate(None)
        for action in ('archive', 'restore'):
            self.assertIn(self.client.post(self.url + action + '/').status_code, (401, 403))
        self.assertEqual(list(OperationsReport.objects.values()), before)

    def test_archive_requires_reports_capability_and_invalid_reason_does_not_save(self):
        for reason in ('x' * 501, None, {'invalid': 'reason'}):
            response = self.client.post(self.url + 'archive/', {'reason': reason}, format='json')
            self.assertEqual(response.status_code, 400, response.data)
        self.report.refresh_from_db()
        self.assertFalse(self.report.is_archived)
        profile = self.accounts['author'].profile
        profile.permissions = ['manage_plots']; profile.save()
        self.assertEqual(self.client.post(self.url + 'archive/').status_code, 403)
        self.assertEqual(self.client.post(self.url + 'restore/').status_code, 403)

    def test_archive_metadata_cannot_be_set_during_submission_and_delete_stays_disabled(self):
        response = self.client.post('/api/operations-reports/', {
            'title': 'New report', 'period_from': str(timezone.localdate()), 'period_to': str(timezone.localdate()),
            'is_archived': True, 'archived_at': timezone.now().isoformat(), 'archive_reason': 'Injected',
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertFalse(response.data['is_archived'])
        self.assertIsNone(response.data['archived_at'])
        self.assertEqual(response.data['archive_reason'], '')
        self.assertEqual(self.client.delete(self.url).status_code, 405)
        self.assertTrue(OperationsReport.objects.filter(pk=self.report.pk).exists())

    def test_archive_and_restore_are_recorded_in_the_staff_office_audit(self):
        self.client.force_authenticate(None)
        token = Token.objects.create(user=self.accounts['author'])
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)
        self.assertEqual(self.client.post(self.url + 'archive/').status_code, 200)
        self.assertEqual(self.client.post(self.url + 'restore/').status_code, 200)
        audit = OfficeAuditEvent.objects.filter(office='staff', resource='operations-reports', target_id=str(self.report.pk))
        self.assertEqual(audit.count(), 2)
        self.assertTrue(audit.filter(action__icontains='archive').exists())
        self.assertTrue(audit.filter(action__icontains='restore').exists())
