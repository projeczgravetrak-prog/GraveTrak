"""Email recovery tied to the current verified mailbox and password."""
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import BoundedSemaphore

from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError
from django.db import close_old_connections, connection, transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from rest_framework import serializers
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from api.models import EmailVerification, PasswordResetChallenge
from api.shared.account_settings import StrictSerializer
from api.shared.email_notifications import BrevoEmailProvider, email_available
from api.shared.email_templates import render_email
from api.shared.email_verification import normalized_email
from api.shared.office_audit import private_response

User = get_user_model()
LIFETIME = timedelta(minutes=10)
RESEND_DELAY = timedelta(seconds=60)
SEND_WINDOW = timedelta(hours=24)
MAX_SENDS = 5
MAX_ATTEMPTS = 5
REQUEST_MESSAGE = 'If this email is verified, an 8-digit reset code will arrive in your inbox. Check Spam as well.'
INVALID_CODE = 'This reset code is invalid or expired. Use your latest code or request a new one.'

_email_workers = ThreadPoolExecutor(max_workers=2, thread_name_prefix='password-reset')
_email_capacity = BoundedSemaphore(16)


class ResetRequest(StrictSerializer):
    email = serializers.EmailField(max_length=254)


class ResetConfirmation(ResetRequest):
    code = serializers.RegexField(r'\A[0-9]{8}\Z', min_length=8, max_length=8, write_only=True)
    new_password = serializers.CharField(max_length=4096, trim_whitespace=False, write_only=True)
    confirm_password = serializers.CharField(max_length=4096, trim_whitespace=False, write_only=True)

    def validate(self, attrs):
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({'confirm_password': 'Passwords do not match.'})
        return attrs


def verified_account(email):
    users = list(User.objects.select_for_update(of=('self',)).filter(
        email__iexact=email, is_active=True,
        email_verification__verified_email=email, email_verification__verified_at__isnull=False,
    ).order_by('pk')[:2])
    if len(users) != 1 or not users[0].has_usable_password():
        return None, None
    # Lock the same user row as profile updates. Recheck verification after
    # acquiring it so an email change cannot race with recovery.
    user = users[0]
    verified = EmailVerification.objects.filter(user=user, verified_email=email, verified_at__isnull=False).first()
    return (user, verified) if verified and normalized_email(user.email) == email else (None, None)


@sensitive_variables('code', 'value')
def hash_code(code, user, verified, requested_at):
    value = f'{user.pk}|{user.password}|{verified.verified_email}|{verified.verified_at.isoformat()}|{requested_at.isoformat()}|{code}'
    return salted_hmac('gravetrak.password-reset', value, algorithm='sha256').hexdigest()


@sensitive_variables('code', 'message')
def deliver_reset_email(email, code, challenge_id, code_hash):
    close_old_connections()
    try:
        message = ('Enter this code on the GraveTrak password reset screen. It expires in 10 minutes and can be used once.\n\n'
                   'If you did not request a reset, you can ignore this email.')
        result, _, _ = BrevoEmailProvider().send(
            recipient=email, subject='Reset your GraveTrak password',
            body=f'Your GraveTrak password reset code is {code}.\n\n{message}',
            html_body=render_email(title='Reset your password', message=message, kind='password_reset', code=code),
        )
        if result in ('failed', 'provider_not_configured'):
            PasswordResetChallenge.objects.filter(pk=challenge_id, code_hash=code_hash).update(code_hash='')
    finally:
        connection.close()


@sensitive_variables('code')
def queue_reset_email(email, code, challenge_id, code_hash):
    # Deliver away from the HTTP request so provider latency cannot reveal
    # whether an address belongs to an account.
    if not _email_capacity.acquire(blocking=False):
        return
    try:
        future = _email_workers.submit(deliver_reset_email, email, code, challenge_id, code_hash)
        future.add_done_callback(lambda _: _email_capacity.release())
    except RuntimeError:
        _email_capacity.release()


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@sensitive_variables('code', 'code_hash')
def request_password_reset(request):
    payload = ResetRequest(data=request.data)
    payload.is_valid(raise_exception=True)
    if not email_available():
        return private_response(Response({'detail': 'Password reset email is temporarily unavailable. Please try again later.'}, status=503))

    email = normalized_email(payload.validated_data['email'])
    with transaction.atomic():
        user, verified = verified_account(email)
        if user:
            now = timezone.now()
            challenge, created = PasswordResetChallenge.objects.get_or_create(user=user, defaults={
                'requested_at': now, 'window_started_at': now,
            })
            if now >= challenge.window_started_at + SEND_WINDOW:
                challenge.window_started_at = now
                challenge.send_count = 0
            if created or (now >= challenge.requested_at + RESEND_DELAY and challenge.send_count < MAX_SENDS):
                code = f'{secrets.randbelow(10**8):08d}'
                code_hash = hash_code(code, user, verified, now)
                challenge.code_hash = code_hash
                challenge.requested_at = now
                challenge.send_count += 1
                challenge.attempts = 0
                challenge.save()
                transaction.on_commit(lambda: queue_reset_email(email, code, challenge.pk, code_hash))
    return private_response(Response({'detail': REQUEST_MESSAGE}, status=202))


@sensitive_post_parameters('code', 'new_password', 'confirm_password')
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@sensitive_variables('data', 'payload', 'password')
def confirm_password_reset(request):
    payload = ResetConfirmation(data=request.data)
    payload.is_valid(raise_exception=True)
    data = payload.validated_data
    with transaction.atomic():
        user, verified = verified_account(normalized_email(data['email']))
        challenge = PasswordResetChallenge.objects.filter(user=user).first() if user else None
        if (not challenge or not challenge.code_hash or challenge.attempts >= MAX_ATTEMPTS
                or timezone.now() >= challenge.requested_at + LIFETIME):
            return private_response(Response({'detail': INVALID_CODE}, status=400))
        expected = hash_code(data['code'], user, verified, challenge.requested_at)
        if not constant_time_compare(expected, challenge.code_hash):
            challenge.attempts += 1
            if challenge.attempts >= MAX_ATTEMPTS:
                challenge.code_hash = ''
            challenge.save(update_fields=['attempts', 'code_hash'])
            return private_response(Response({'detail': INVALID_CODE}, status=400))

        password = data['new_password']
        try:
            password_validation.validate_password(password, user=user)
        except ValidationError as error:
            return private_response(Response({'new_password': error.messages}, status=400))
        user.set_password(password)
        user.save(update_fields=['password'])
        Token.objects.filter(user=user).delete()
        challenge.code_hash = ''
        challenge.save(update_fields=['code_hash'])
    return private_response(Response({'detail': 'Password reset. Sign in with your new password.'}))
