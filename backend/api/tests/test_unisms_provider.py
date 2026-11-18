import base64
import json
import uuid
from io import StringIO
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from api.models import BurialApplication, SmsOutbox, UserProfile
from api.shared.notifications import NotificationService, SmsService
from api.shared.sms_provider import UniSmsProvider, get_sms_provider, sms_available


CONFIG = dict(SMS_PROVIDER='unisms', UNISMS_ENABLED=True, UNISMS_SECRET_KEY='sk_test-secret',
              UNISMS_SENDER_ID='Unisoft', UNISMS_TEST_RECIPIENT='', PHILSMS_ENABLED=False,
              BREVO_EMAIL_ENABLED=False)


@override_settings(**CONFIG)
class UniSmsTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('unisms-test')
        self.profile = UserProfile.objects.create(user=self.user, contact_number='09123456789',
                                                  preferences={'sms_notifications': True})
        self.app = BurialApplication.objects.create(application_id='UNISMS-TEST', deceased_name='Private Person',
            deceased_date_of_death=timezone.localdate(), applicant_name='Applicant',
            applicant_relationship='other', applicant_address='Private address', submitted_by=self.user)

    def event(self, key='unisms:1', kind='manual_notification'):
        return NotificationService.create(self.app, kind, 'Update', 'Full in-app details remain here.',
            key, 'GraveTrak: Original long content including https://example.test and sensitive details.')

    @patch('api.shared.sms_provider.build_opener')
    def test_basic_auth_payload_and_provider_acceptance(self, opener):
        opener.return_value.open.return_value.__enter__.return_value.read.return_value = (
            b'{"message":{"status":"pending","reference_id":"msg_test-1"}}')
        self.assertEqual(UniSmsProvider().send(recipient='+639123456789', message='GraveTrak: Update',
                         idempotency_key='event:1'), ('accepted', 'msg_test-1', ''))
        request = opener.return_value.open.call_args.args[0]
        self.assertEqual(request.full_url, 'https://unismsapi.com/api/sms')
        self.assertEqual(request.get_header('User-agent'), 'GraveTrak/1.0 (UniSMS integration)')
        self.assertEqual(request.get_header('Authorization'),
                         'Basic ' + base64.b64encode(b'sk_test-secret:').decode())
        self.assertEqual(json.loads(request.data), {
            'recipient': '+639123456789', 'content': 'GraveTrak: Update',
            'sender_id': 'Unisoft', 'metadata': {'event_key': 'event:1'}})
        self.assertEqual(opener.return_value.open.call_args.kwargs['timeout'], 10)

    @patch('api.shared.sms_provider.build_opener')
    def test_response_contract_errors_and_secrets_are_not_echoed(self, opener):
        response = opener.return_value.open.return_value.__enter__.return_value
        for payload, status in [
            ({'message': {'status': 'sent', 'reference_id': 'msg_sent'}}, 'accepted'),
            ({'message': {'status': 'retrying', 'reference_id': 'msg_retry'}}, 'accepted'),
            ({'message': {'status': 'failed', 'reference_id': 'msg_failed', 'fail_reason': 'sk_test-secret'}}, 'failed'),
            ({'message': {'status': 'pending'}}, 'unknown'),
            ({'message': []}, 'unknown'), ({'message': {'status': 'unexpected'}}, 'unknown'),
            ({'errors': 'sk_test-secret'}, 'unknown'),
        ]:
            response.read.return_value = json.dumps(payload).encode()
            result = UniSmsProvider().send(recipient='+639123456789', message='GraveTrak: Update', idempotency_key='k')
            self.assertEqual(result[0], status)
            self.assertNotIn('sk_test-secret', result[2])
        response.read.return_value = b'not-json'
        self.assertEqual(UniSmsProvider().send(recipient='+639123456789', message='Update', idempotency_key='k')[0], 'unknown')

    @patch('api.shared.sms_provider.build_opener')
    def test_network_http_failures_and_redirects_do_not_expose_responses(self, opener):
        for error, status in [(HTTPError('url', code, 'sk_test-secret', {}, None), state)
                              for code, state in [(401, 'failed'), (422, 'failed'), (429, 'failed'),
                                                  (408, 'unknown'), (503, 'unknown'), (302, 'unknown')]] + [
                (URLError('sk_test-secret'), 'unknown'), (TimeoutError(), 'unknown')]:
            opener.return_value.open.side_effect = error
            result = UniSmsProvider().send(recipient='+639123456789', message='Update', idempotency_key='k')
            self.assertEqual(result[0], status)
            self.assertNotIn('sk_test-secret', result[2])

    @patch('api.shared.sms_provider.build_opener')
    def test_long_unicode_and_link_messages_do_not_consume_demo_credits(self, opener):
        for message in ['', 'x' * 161, 'Use https://example.test', 'Use www.example.test', 'An emoji \U0001f600']:
            self.assertEqual(UniSmsProvider().send(recipient='+639123456789', message=message, idempotency_key='k')[0], 'failed')
        opener.assert_not_called()

    def test_provider_selection_does_not_fall_back_to_another_enabled_provider(self):
        self.assertEqual(get_sms_provider().name, 'unisms')
        for config in [dict(UNISMS_ENABLED=False), dict(UNISMS_SECRET_KEY=''),
                       dict(UNISMS_SECRET_KEY='bad\nkey'), dict(UNISMS_SENDER_ID=''),
                       dict(UNISMS_SENDER_ID='TooLongSenderName'), dict(SMS_PROVIDER='unknown')]:
            with override_settings(PHILSMS_ENABLED=True, PHILSMS_API_TOKEN='legacy-key',
                                   PHILSMS_SENDER_ID='PhilSMS', **config):
                self.assertFalse(sms_available())

    @patch('api.shared.sms_provider.UniSmsProvider.send', return_value=('accepted', 'msg_test', ''))
    def test_new_events_send_once_after_commit_and_store_the_actual_short_message(self, send):
        with self.captureOnCommitCallbacks(execute=True):
            notification = self.event()
            self.event()
            send.assert_not_called()
        row = SmsOutbox.objects.get()
        self.assertEqual(row.provider, 'unisms')
        self.assertEqual(row.status, 'accepted')
        self.assertEqual(row.provider_message_id, 'msg_test')
        self.assertIsNone(row.sent_at)
        self.assertLessEqual(len(row.message), 160)
        self.assertTrue(row.message.isascii())
        self.assertNotIn('http', row.message)
        self.assertNotIn('Private', row.message)
        self.assertEqual(notification.message, 'Full in-app details remain here.')
        self.assertEqual(send.call_args.kwargs['message'], row.message)
        SmsService.deliver(row.pk)
        call_command('send_pending_sms', stdout=StringIO())
        send.assert_called_once()

    @patch('api.shared.sms_provider.UniSmsProvider.send')
    def test_rollback_disabled_history_and_opt_out_never_send(self, send):
        with self.captureOnCommitCallbacks(execute=True):
            with self.assertRaises(ValueError):
                with transaction.atomic():
                    self.event('rolled-back')
                    raise ValueError('rollback')
            with override_settings(UNISMS_ENABLED=False):
                self.event('disabled')
            self.profile.preferences = {'sms_notifications': False}
            self.profile.save()
            self.event('opted-out')
        call_command('send_pending_sms', stdout=StringIO())
        send.assert_not_called()
        self.assertEqual(set(SmsOutbox.objects.values_list('status', flat=True)),
                         {'provider_not_configured', 'opted_out'})

    @patch('api.shared.sms_provider.UniSmsProvider.send', return_value=('unknown', '', 'Check provider dashboard.'))
    def test_ambiguous_attempts_are_not_retried(self, send):
        with self.captureOnCommitCallbacks(execute=True):
            self.event()
        row = SmsOutbox.objects.get()
        self.assertEqual(row.status, 'unknown')
        SmsService.deliver(row.pk)
        call_command('send_pending_sms', stdout=StringIO())
        send.assert_called_once()

    @patch('api.shared.sms_provider.UniSmsProvider.send', return_value=('accepted', 'msg_test', ''))
    def test_rechecks_preferences_number_and_demo_recipient_before_dispatch(self, send):
        self.event('opt-out')
        self.profile.preferences = {'sms_notifications': False}
        self.profile.save()
        SmsService.deliver(SmsOutbox.objects.get(event_key='opt-out').pk)
        self.profile.preferences = {'sms_notifications': True}
        self.profile.save()
        self.event('number-changed')
        self.profile.contact_number = '09999999999'
        self.profile.save()
        SmsService.deliver(SmsOutbox.objects.get(event_key='number-changed').pk)
        with override_settings(UNISMS_TEST_RECIPIENT='09123456789'):
            self.event('other-demo-number')
            SmsService.deliver(SmsOutbox.objects.get(event_key='other-demo-number').pk)
        self.assertEqual(SmsOutbox.objects.get(event_key='other-demo-number').status, 'invalid_recipient')
        send.assert_not_called()
        with override_settings(UNISMS_TEST_RECIPIENT='+639999999999'):
            self.event('allowed-demo')
            SmsService.deliver(SmsOutbox.objects.get(event_key='allowed-demo').pk)
        send.assert_called_once()

    @patch('api.shared.sms_provider.UniSmsProvider.send', return_value=('accepted', 'msg_owner', ''))
    def test_without_test_recipient_each_opted_in_owner_receives_at_their_own_number(self, send):
        with self.captureOnCommitCallbacks(execute=True):
            self.event('unrestricted:first')
            for label, number, opted_in in (
                ('second', '+639999999999', True),
                ('opted-out', '09171111111', False),
                ('invalid', '123', True),
            ):
                owner = get_user_model().objects.create_user('unisms-owner-' + label)
                UserProfile.objects.create(user=owner, contact_number=number,
                    preferences={'sms_notifications': opted_in})
                application = BurialApplication.objects.create(application_id='UNISMS-' + label,
                    deceased_name='Fixture Person', deceased_date_of_death=timezone.localdate(),
                    applicant_name='Fixture Applicant', submitted_by=owner)
                NotificationService.create(application, 'manual_notification', 'Fixture Update',
                    'See your application.', 'unrestricted:' + label, 'GraveTrak: Fixture update.')
            send.assert_not_called()
        self.assertEqual(send.call_count, 2)
        self.assertEqual({call.kwargs['recipient'] for call in send.call_args_list},
                         {'+639123456789', '+639999999999'})
        self.assertEqual(dict(SmsOutbox.objects.values_list('event_key', 'status')), {
            'unrestricted:first': 'accepted', 'unrestricted:second': 'accepted',
            'unrestricted:opted-out': 'opted_out', 'unrestricted:invalid': 'invalid_recipient',
        })
        for record in SmsOutbox.objects.all():
            SmsService.deliver(record.pk)
        self.assertEqual(send.call_count, 2)

    @patch('api.shared.sms_provider.UniSmsProvider.send', return_value=('accepted', 'msg_new-provider', ''))
    def test_switching_provider_never_sends_an_old_providers_pending_event(self, send):
        with override_settings(SMS_PROVIDER='philsms', PHILSMS_ENABLED=True,
                               PHILSMS_API_TOKEN='legacy', PHILSMS_SENDER_ID='PhilSMS'):
            self.event('legacy-provider')
        self.event('new-provider')
        call_command('send_pending_sms', stdout=StringIO())
        self.assertEqual(send.call_count, 1)
        self.assertEqual(SmsOutbox.objects.get(event_key='legacy-provider').status, 'pending')

    @patch('api.shared.sms_provider.build_opener')
    def test_cmo_action_reaches_unisms_once_and_appears_in_office_logs_and_owner_bell(self, opener):
        opener.return_value.open.return_value.__enter__.return_value.read.return_value = (
            b'{"message":{"status":"pending","reference_id":"msg_cmo-demo"}}')
        mayor = get_user_model().objects.create_user('unisms-mayor')
        UserProfile.objects.create(user=mayor, role='mayor')
        client = APIClient()
        client.force_authenticate(mayor)
        data = {'message': 'Full application details for the owner.',
                'idempotency_key': str(uuid.uuid4()), 'phone': '09999999999'}
        with self.captureOnCommitCallbacks(execute=True):
            for _ in range(2):
                response = client.post(f'/api/burial-applications/{self.app.pk}/notify/', data, format='json')
                self.assertEqual(response.status_code, 200, response.data)
            opener.assert_not_called()
        opener.return_value.open.assert_called_once()
        row = SmsOutbox.objects.get()
        self.assertEqual(row.status, 'accepted')
        self.assertEqual(row.provider, 'unisms')
        sent = json.loads(opener.return_value.open.call_args.args[0].data)
        self.assertEqual(sent['recipient'], '+639123456789')
        self.assertEqual(sent['content'], row.message)
        self.assertLessEqual(len(sent['content']), 160)
        logs = client.get('/api/notification-logs/?channel=sms')
        self.assertEqual(logs.status_code, 200, logs.data)
        self.assertEqual(logs.data['results'][0]['message'], row.message)
        self.assertEqual(logs.data['results'][0]['provider_message_id'], 'msg_cmo-demo')
        self.assertNotIn(CONFIG['UNISMS_SECRET_KEY'], str(logs.data))
        client.force_authenticate(self.user)
        notices = client.get('/api/notifications/')
        self.assertEqual(notices.data[0]['message'], data['message'])

    def test_profile_exposes_availability_without_secret_and_opt_in_works(self):
        client = APIClient()
        client.force_authenticate(self.user)
        response = client.get('/api/profile/')
        self.assertTrue(response.data['notification_channels']['sms_available'])
        self.assertNotIn(CONFIG['UNISMS_SECRET_KEY'], str(response.data))
        response = client.patch('/api/profile/preferences/', {'sms_notifications': True}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

    def test_every_event_message_is_one_part_and_burial_is_not_prematurely_confirmed(self):
        kinds = ['interview_scheduled', 'interview_rescheduled', 'documents_correction',
                 'burial_completed', 'manual_notification', 'rejected', 'approved']
        self.app.burial_location = 'Old Cemetery'
        for kind in kinds:
            self.event('short:' + kind, kind)
            message = SmsOutbox.objects.get(event_key='short:' + kind).message
            self.assertLessEqual(len(message), 160, message)
            self.assertTrue(message.isascii())
        approval = SmsOutbox.objects.get(event_key='short:approved').message
        self.assertIn('burial confirmation is pending', approval)
        self.assertNotIn('has been confirmed', approval)
