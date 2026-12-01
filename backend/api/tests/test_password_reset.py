from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from api.models import EmailVerification, PasswordResetChallenge, UserProfile
from api.shared.password_reset import MAX_ATTEMPTS, MAX_SENDS, LIFETIME, RESEND_DELAY, SEND_WINDOW


@override_settings(BREVO_EMAIL_ENABLED=True, BREVO_API_KEY='fixture-only', BREVO_SENDER_EMAIL='sender@example.test')
class PasswordResetTests(APITestCase):
    request_url = '/api/password-reset/request/'
    confirm_url = '/api/password-reset/confirm/'
    original = 'Fixture-Original!86'
    replacement = 'Fixture-Recovery!48'

    def setUp(self):
        self.deliver = self.enterContext(patch('api.shared.password_reset.queue_reset_email'))

    def make_user(self, role='user', *, verified=True, active=True):
        email = f'{role}@example.test'
        user = get_user_model().objects.create_user(email, email=email, password=self.original, is_active=active)
        UserProfile.objects.create(user=user, role=role)
        if verified:
            EmailVerification.objects.create(user=user, verified_email=email, verified_at=timezone.now())
        return user

    def request_code(self, email):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(self.request_url, {'email': email}, format='json')

    def confirm(self, email, code, password=None, **overrides):
        password = password or self.replacement
        return self.client.post(self.confirm_url, {'email': email, 'code': code,
            'new_password': password, 'confirm_password': password, **overrides}, format='json')

    def issued_code(self):
        return self.deliver.call_args.args[1]

    def test_all_roles_can_reset_and_old_sessions_are_revoked(self):
        for role in ('user', 'staff', 'planning', 'mayor'):
            with self.subTest(role=role):
                user = self.make_user(role)
                token = Token.objects.create(user=user)
                request = self.request_code(user.email.upper())
                self.assertEqual(request.status_code, 202)
                self.assertIn('no-store', request['Cache-Control'])
                self.assertEqual(self.deliver.call_args.args[0], user.email)
                code = self.issued_code()
                self.assertNotIn(code, str(request.data))
                challenge = PasswordResetChallenge.objects.get(user=user)
                self.assertNotEqual(challenge.code_hash, code)

                confirmation = self.confirm(user.email, code)
                self.assertEqual(confirmation.status_code, 200, confirmation.data)
                self.assertNotIn('token', confirmation.data)
                self.assertEqual(self.client.get('/api/profile/', HTTP_AUTHORIZATION=f'Token {token.key}').status_code, 401)
                self.assertEqual(self.confirm(user.email, code).status_code, 400)
                for password, status in ((self.original, 401), (self.replacement, 200)):
                    response = self.client.post('/api/login/', {'email': user.email, 'password': password}, format='json')
                    self.assertEqual(response.status_code, status)
                    if status == 200:
                        self.assertEqual(response.data['user']['role'], role)

    def test_requests_do_not_disclose_account_or_verification_status(self):
        verified = self.make_user()
        unverified = self.make_user('planning', verified=False)
        inactive = self.make_user('staff', active=False)
        accepted = self.request_code(verified.email)
        for email in (unverified.email, inactive.email, 'missing@example.test', verified.email):
            result = self.request_code(email)
            self.assertEqual((result.status_code, result.data), (202, accepted.data))
        self.deliver.assert_called_once()
        self.assertEqual(PasswordResetChallenge.objects.count(), 1)
        self.assertEqual(self.confirm(unverified.email, self.issued_code()).status_code, 400)

    def test_challenge_expires_and_wrong_codes_are_bounded(self):
        user = self.make_user()
        self.request_code(user.email)
        code = self.issued_code()
        wrong = '00000000' if code != '00000000' else '11111111'
        request_time = PasswordResetChallenge.objects.get(user=user).requested_at
        with patch('api.shared.password_reset.timezone.now', return_value=request_time + LIFETIME):
            self.assertEqual(self.confirm(user.email, code).status_code, 400)
        for _ in range(MAX_ATTEMPTS):
            self.assertEqual(self.confirm(user.email, wrong).status_code, 400)
        challenge = PasswordResetChallenge.objects.get(user=user)
        self.assertEqual(challenge.attempts, MAX_ATTEMPTS)
        self.assertEqual(challenge.code_hash, '')
        self.assertEqual(self.confirm(user.email, code).status_code, 400)

    def test_resend_cooldown_and_daily_limit_are_independent_from_email_verification(self):
        user = self.make_user()
        with patch('api.shared.password_reset.secrets.randbelow', side_effect=range(1, MAX_SENDS + 2)):
            self.request_code(user.email)
            first_code = self.issued_code()
            started = PasswordResetChallenge.objects.get(user=user).requested_at
            self.request_code(user.email)
            self.deliver.assert_called_once()
            for index in range(1, MAX_SENDS + 1):
                with patch('api.shared.password_reset.timezone.now', return_value=started + index * RESEND_DELAY):
                    self.assertEqual(self.request_code(user.email).status_code, 202)
                    if index == 1:
                        self.assertEqual(self.confirm(user.email, first_code).status_code, 400)
            self.assertEqual(self.deliver.call_count, MAX_SENDS)
            with patch('api.shared.password_reset.timezone.now', return_value=started + SEND_WINDOW):
                self.request_code(user.email)
            self.assertEqual(self.deliver.call_count, MAX_SENDS + 1)
        self.assertEqual(EmailVerification.objects.get(user=user).send_count, 0)

    def test_address_or_password_change_invalidates_an_outstanding_code(self):
        user = self.make_user()
        self.request_code(user.email)
        code = self.issued_code()
        original_address = user.email
        user.email = 'new@example.test'
        user.save(update_fields=['email'])
        self.assertEqual(self.confirm(original_address, code).status_code, 400)
        user.email = original_address
        user.set_password('Other-Authorized-Change!1')
        user.save(update_fields=['email', 'password'])
        self.assertEqual(self.confirm(original_address, code).status_code, 400)

    def test_password_validation_leaves_a_valid_code_available(self):
        user = self.make_user()
        self.request_code(user.email)
        code = self.issued_code()
        result = self.confirm(user.email, code, '12345678')
        self.assertEqual(result.status_code, 400)
        self.assertIn('new_password', result.data)
        self.assertEqual(self.confirm(user.email, code, confirm_password='Different!23').status_code, 400)
        self.assertEqual(self.confirm(user.email, code).status_code, 200)

    @override_settings(BREVO_EMAIL_ENABLED=False)
    def test_unavailable_email_has_a_uniform_error_and_does_not_spend_budget(self):
        user = self.make_user()
        self.assertEqual(self.request_code(user.email).status_code, 503)
        self.assertEqual(self.request_code('missing@example.test').status_code, 503)
        self.deliver.assert_not_called()
        self.assertFalse(PasswordResetChallenge.objects.exists())
