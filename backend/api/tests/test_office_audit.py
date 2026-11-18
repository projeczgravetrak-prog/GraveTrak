from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from api.models import CemeterySection, OfficeAuditEvent, UserProfile


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False)
class OfficeAuditTests(APITestCase):
    url = '/api/office-audit-logs/'
    export_url = '/api/office-audit-logs/export/'

    @classmethod
    def setUpTestData(cls):
        cls.users = {}
        cls.tokens = {}
        for role in ('mayor', 'planning', 'staff', 'user'):
            user = get_user_model().objects.create_user(username=f'audit-{role}@example.test', first_name=role.title())
            UserProfile.objects.update_or_create(user=user, defaults={'role': role})
            cls.users[role] = user
            cls.tokens[role] = Token.objects.create(user=user).key
            if role != 'user':
                OfficeAuditEvent.objects.create(office=role, actor=user, actor_name=user.get_full_name(), action=f'Only {role}', details=f'Private {role} activity')

    def login_office(self, role):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.tokens[role]}')

    def test_every_office_including_mayor_reads_only_its_own_events(self):
        for office in ('mayor', 'planning', 'staff'):
            self.login_office(office)
            response = self.client.get(self.url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['office'], office)
            self.assertEqual(response.data['count'], 1)
            self.assertEqual({row['office'] for row in response.data['results']}, {office})
            self.assertEqual(response.data['results'][0]['action'], f'Only {office}')
            self.assertIn('no-store', response['Cache-Control'])
            self.assertIn('Authorization', response['Vary'])

    def test_scope_is_office_not_just_current_user(self):
        colleague = get_user_model().objects.create_user('cpdo-colleague')
        UserProfile.objects.create(user=colleague, role='planning')
        OfficeAuditEvent.objects.create(office='planning', actor=colleague, actor_name='CPDO colleague', action='Colleague activity')
        self.login_office('planning')
        self.assertEqual(self.client.get(self.url).data['count'], 2)

    def test_office_override_is_denied_for_list_and_csv(self):
        for office, other in [('planning', 'mayor'), ('mayor', 'planning'), ('staff', 'mayor')]:
            self.login_office(office)
            for url in (self.url, self.export_url):
                self.assertEqual(self.client.get(url, {'office': other}).status_code, 403)

    def test_citizens_anonymous_and_invalid_tokens_are_denied(self):
        self.login_office('user')
        for url in (self.url, self.export_url):
            self.assertEqual(self.client.get(url).status_code, 403)
        self.client.credentials()
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION='Token invalid')
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_audit_api_cannot_create_modify_or_delete_events(self):
        self.login_office('mayor')
        for method in ('post', 'patch', 'put', 'delete'):
            response = getattr(self.client, method)(self.url, {'office': 'planning', 'actor_id': self.users['planning'].pk}, format='json')
            self.assertEqual(response.status_code, 405)
        self.assertEqual(OfficeAuditEvent.objects.count(), 3)

    def test_export_is_office_scoped_and_records_export_for_that_office(self):
        self.login_office('planning')
        response = self.client.get(self.export_url)
        self.assertEqual(response.status_code, 200)
        text = response.content.decode()
        self.assertIn('Private planning activity', text)
        self.assertIn('Asia/Manila', text)
        self.assertIn('+08:00', text)
        self.assertNotIn('Private mayor activity', text)
        self.assertNotIn('Private staff activity', text)
        self.assertIn('planning-audit-logs', response['Content-Disposition'])
        self.assertIn('no-store', response['Cache-Control'])
        self.assertTrue(OfficeAuditEvent.objects.filter(office='planning', actor=self.users['planning'], action='Exported office audit logs').exists())

    def test_csv_does_not_evaluate_spreadsheet_formulas(self):
        self.login_office('staff')
        OfficeAuditEvent.objects.create(office='staff', actor_name='=1+1', action='+SUM(1)', details='@formula')
        text = self.client.get(self.export_url).content.decode()
        self.assertIn("'=1+1", text)
        self.assertIn("'+SUM(1)", text)
        self.assertIn("'@formula", text)

    def test_pagination_never_includes_other_offices(self):
        self.login_office('planning')
        OfficeAuditEvent.objects.bulk_create([OfficeAuditEvent(office='planning', actor_name='CPDO', action=f'Activity {i}') for i in range(30)])
        first = self.client.get(self.url).data
        second = self.client.get(self.url, {'page': 2}).data
        self.assertEqual(first['count'], 31)
        self.assertEqual(len(first['results']), 25)
        self.assertEqual(len(second['results']), 6)
        self.assertFalse({row['id'] for row in first['results']} & {row['id'] for row in second['results']})
        for page in ('bad', 0, 999):
            self.assertEqual(self.client.get(self.url, {'page': page}).status_code, 400)

    def test_server_records_real_mutations_without_payload_secrets_or_spoofed_office(self):
        self.login_office('mayor')
        payload = {'email': 'audit-created@example.test', 'password': 'Silver!Cloud-9472', 'first_name': 'Private subject', 'role': 'user', 'office': 'planning'}
        response = self.client.post('/api/users/', payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        event = OfficeAuditEvent.objects.get(action='Created user')
        self.assertEqual(event.office, 'mayor')
        self.assertEqual(event.actor_id, self.users['mayor'].pk)
        self.assertEqual(event.target_id, str(response.data['id']))
        self.assertNotIn(payload['password'], event.details)
        self.assertNotIn(payload['email'], event.details)
        self.assertNotIn(payload['first_name'], event.details)

    def test_failed_mutations_do_not_claim_a_successful_change(self):
        self.login_office('planning')
        before = OfficeAuditEvent.objects.count()
        response = self.client.post('/api/users/', {'email': 'blocked@example.test'}, format='json')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(OfficeAuditEvent.objects.count(), before)

    def test_office_is_captured_before_the_actor_changes_role(self):
        self.login_office('mayor')
        response = self.client.patch(f'/api/users/{self.users["mayor"].pk}/', {'role': 'planning', 'permissions': ['manage_users']}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        event = OfficeAuditEvent.objects.get(action='Updated user')
        self.assertEqual(event.office, 'mayor')

    def test_cpdo_and_cemetery_mutations_are_recorded_in_their_own_offices(self):
        self.login_office('planning')
        section = CemeterySection.objects.create(name='Audit section', zone_code='AUDIT-SECTION')
        response = self.client.patch(f'/api/cemetery-sections/{section.pk}/', {'description': 'Updated planning note'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(OfficeAuditEvent.objects.filter(office='planning', action='Updated cemetery section', target_id=str(section.pk)).exists())
        self.login_office('staff')
        response = self.client.post('/api/graves/', {'grave_id': 'AUDIT-G-1', 'name': 'Test grave', 'location': 'Test section', 'status': 'available'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(OfficeAuditEvent.objects.filter(office='staff', action='Created grave').exists())
        self.assertFalse(OfficeAuditEvent.objects.filter(office='mayor', action='Created grave').exists())

    def test_audit_failure_does_not_turn_a_saved_change_into_a_failed_response(self):
        self.login_office('mayor')
        with patch('api.shared.office_audit.record_event', side_effect=RuntimeError('Audit unavailable')), patch('api.shared.office_audit.logger.exception') as logged:
            response = self.client.patch(f'/api/users/{self.users["user"].pk}/', {'first_name': 'Updated'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.users['user'].refresh_from_db()
        self.assertEqual(self.users['user'].first_name, 'Updated')
        logged.assert_called_once()
