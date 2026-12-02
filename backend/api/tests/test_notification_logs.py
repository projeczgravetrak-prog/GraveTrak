from datetime import date, datetime, timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase

from api.models import BurialApplication, EmailOutbox, Notification, SmsOutbox, UserProfile


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False)
class NotificationLogTests(APITestCase):
    url = '/api/notification-logs/'

    def setUp(self):
        self.accounts = {}
        for role in ['mayor', 'staff', 'planning', 'user']:
            user = get_user_model().objects.create_user(username=f'logs-{role}', email=f'{role}@example.com')
            UserProfile.objects.update_or_create(user=user, defaults={'role': role})
            self.accounts[role] = user
        self.app = BurialApplication.objects.create(application_id='LOG-001', deceased_name='Sample Person',
            deceased_date_of_death=date(2026, 1, 1), applicant_name='Sample Applicant', submitted_by=self.accounts['user'])
        self.notice = Notification.objects.create(recipient=self.accounts['user'], application=self.app,
            notification_type='approved', title='Application approved', message='Original notification')
        self.email = EmailOutbox.objects.create(notification=self.notice, recipient_email='original@example.com',
            subject='Saved email subject', body='Exact recorded email\nSecond line.', status='accepted', provider_message_id='email-123')
        self.sms = SmsOutbox.objects.create(event_key='log-sms-1', application=self.app, recipient=self.accounts['user'],
            notification=self.notice, notification_type='approved', recipient_number='+639123456789',
            message='Exact recorded SMS.', status='failed', error_message='Provider rejected request.')
        self.client.force_authenticate(self.accounts['mayor'])

    def test_only_mayor_can_read_and_endpoint_cannot_write(self):
        for role in ['staff', 'planning', 'user']:
            self.client.force_authenticate(self.accounts[role])
            for channel in ['email', 'sms']:
                self.assertEqual(self.client.get(self.url, {'channel': channel}).status_code, 403)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url).status_code, [401, 403])
        self.client.force_authenticate(self.accounts['mayor'])
        for method in ['post', 'patch', 'put', 'delete']:
            self.assertEqual(getattr(self.client, method)(self.url).status_code, 405)

    @override_settings(BREVO_EMAIL_ENABLED=False, BREVO_API_KEY='', BREVO_SENDER_EMAIL='')
    def test_email_configuration_exposes_missing_setting_names_only(self):
        blocked = self.client.get(self.url).data
        self.assertEqual(blocked['email_configuration_issues'], [
            'BREVO_EMAIL_ENABLED', 'BREVO_API_KEY', 'BREVO_SENDER_EMAIL',
        ])
        with override_settings(BREVO_EMAIL_ENABLED=True, BREVO_API_KEY='private-test-key',
                               BREVO_SENDER_EMAIL='private-test@example.com'):
            ready = self.client.get(self.url)
            self.assertEqual(ready.data['email_configuration_issues'], [])
            self.assertNotIn(b'private-test', ready.content)
        sms = self.client.get(self.url, {'channel': 'sms'}).data
        self.assertNotIn('email_configuration_issues', sms)

    def test_read_returns_recorded_text_and_does_not_send_or_mark_read(self):
        with patch('api.shared.email_notifications.BrevoEmailProvider.send') as email_send, patch('api.shared.sms_provider.PhilSmsProvider.send') as sms_send:
            response = self.client.get(self.url)
            self.assertEqual(response.status_code, 200)
            row = response.data['results'][0]
            self.assertEqual(row['recipient'], 'original@example.com')
            self.assertEqual(row['message'], self.email.body)
            self.assertEqual(row['status'], 'accepted')
            self.assertIsNone(row['sent_at'])
            self.assertEqual(row['provider_message_id'], 'email-123')
            self.assertIn('no-store', response['Cache-Control'])
            sms = self.client.get(self.url, {'channel': 'sms'}).data['results'][0]
            self.assertEqual(sms['message'], self.sms.message)
            self.assertEqual(sms['error_message'], self.sms.error_message)
            email_send.assert_not_called(); sms_send.assert_not_called()
        self.notice.refresh_from_db()
        self.assertFalse(self.notice.read)
        self.assertFalse(self.notice.sent)

    def test_filters_use_manila_date_boundaries_and_validate_input(self):
        # 16:00 UTC is midnight of the next day in the Philippines.
        EmailOutbox.objects.filter(pk=self.email.pk).update(created_at=datetime(2026, 11, 3, 16, 0, tzinfo=timezone.utc))
        self.assertEqual(self.client.get(self.url, {'date_from': '2026-11-04', 'date_to': '2026-11-04'}).data['count'], 1)
        self.assertEqual(self.client.get(self.url, {'date_to': '2026-11-03'}).data['count'], 0)
        for term in ['LOG-001', 'original@example.com', 'Second line']:
            self.assertEqual(self.client.get(self.url, {'search': term, 'status': 'accepted'}).data['count'], 1)
        self.assertEqual(self.client.get(self.url, {'status': 'failed'}).data['count'], 0)
        self.assertEqual(self.client.get(self.url, {'channel': 'sms', 'search': '456789', 'status': 'failed'}).data['count'], 1)
        for query in [{'channel': 'all'}, {'status': 'delivered'}, {'page': 'bad'}, {'page': 0},
                      {'date_from': 'bad'}, {'date_from': '2026-11-05', 'date_to': '2026-11-04'}]:
            self.assertEqual(self.client.get(self.url, query).status_code, 400)

    def test_pagination_is_stable_and_empty_results_are_valid(self):
        for index in range(12):
            notice = Notification.objects.create(recipient=self.accounts['user'], notification_type='system_alert',
                title='Test', message='Message')
            EmailOutbox.objects.create(notification=notice, recipient_email='test@example.com', subject='Test', body='Message')
        first = self.client.get(self.url).data
        second = self.client.get(self.url, {'page': 2}).data
        self.assertEqual(first['count'], 13)
        self.assertEqual(len(first['results']), 10)
        self.assertEqual(len(second['results']), 3)
        self.assertFalse({row['id'] for row in first['results']} & {row['id'] for row in second['results']})
        self.assertEqual(self.client.get(self.url, {'page': 999}).data['page'], 2)
        empty = self.client.get(self.url, {'search': 'no-match'}).data
        self.assertEqual(empty['results'], [])
        self.assertEqual(empty['total_pages'], 1)

    def test_sms_without_notification_or_recipient_still_has_recorded_content(self):
        SmsOutbox.objects.filter(pk=self.sms.pk).update(notification=None, recipient=None)
        row = self.client.get(self.url, {'channel': 'sms'}).data['results'][0]
        self.assertEqual(row['recipient_name'], '')
        self.assertEqual(row['recipient'], '+639123456789')
        self.assertEqual(row['message'], self.sms.message)
        self.assertEqual(row['application_id'], 'LOG-001')
