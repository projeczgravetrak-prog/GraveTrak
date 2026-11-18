"""SMS transports. Never log credentials, message bodies, or raw responses."""
import base64
import json
import re
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.conf import settings


def sms_available():
    provider = sms_provider_name()
    if provider == 'unisms':
        return unisms_available()
    return provider == 'philsms' and philsms_available()


def sms_provider_name():
    return str(getattr(settings, 'SMS_PROVIDER', 'philsms')).strip().lower()


def philsms_available():
    return bool(settings.PHILSMS_ENABLED and settings.PHILSMS_API_TOKEN.strip()
                and settings.PHILSMS_SENDER_ID.strip()
                and len(settings.PHILSMS_SENDER_ID.strip()) <= 11
                and settings.PHILSMS_BASE_URL in (
                    'https://dashboard.philsms.com/api/v3',
                    'https://app.philsms.com/api/v3'))


def unisms_available():
    key = settings.UNISMS_SECRET_KEY.strip()
    sender = settings.UNISMS_SENDER_ID.strip()
    return bool(settings.UNISMS_ENABLED and key and not any(char.isspace() for char in key)
                and re.fullmatch(r'[A-Za-z0-9+]{3,11}', sender))


def get_sms_provider():
    return {'philsms': PhilSmsProvider, 'unisms': UniSmsProvider}.get(sms_provider_name(), lambda: None)()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class PhilSmsProvider:
    name = 'philsms'

    def send(self, *, recipient, message, idempotency_key):
        # PhilSMS documents no idempotency parameter. The outbox claims each
        # event once, and never automatically retries an ambiguous request.
        if not philsms_available():
            return 'failed', '', 'PhilSMS is not configured.'
        payload = json.dumps({'recipient': recipient.lstrip('+'),
                              'sender_id': settings.PHILSMS_SENDER_ID.strip(),
                              'type': 'plain' if message.isascii() else 'unicode',
                              'message': message}).encode('utf-8')
        request = Request(settings.PHILSMS_BASE_URL + '/sms/send', data=payload,
                          headers={'Authorization': 'Bearer ' + settings.PHILSMS_API_TOKEN.strip(),
                                   'Accept': 'application/json', 'Content-Type': 'application/json'},
                          method='POST')
        try:
            with build_opener(NoRedirect()).open(request, timeout=10) as response:
                result = json.loads(response.read(1024 * 1024))
        except HTTPError as exc:
            status = 'failed' if 400 <= exc.code < 500 and exc.code != 408 else 'unknown'
            return status, '', f'PhilSMS HTTP {exc.code}. Check the provider dashboard before retrying.'
        except (URLError, TimeoutError, OSError, ValueError):
            return 'unknown', '', 'Delivery outcome is unknown. Check the PhilSMS dashboard; no automatic retry.'
        if not isinstance(result, dict) or result.get('status') not in ('success', 'error'):
            return 'unknown', '', 'Unrecognized PhilSMS response. Check the provider dashboard.'
        if result['status'] == 'error':
            return 'failed', '', 'PhilSMS rejected the request. Check credits, sender ID, and account restrictions.'
        data = result.get('data', {})
        if isinstance(data, list):
            data = data[0] if data else {}
        uid = str(data.get('uid', '') or '')[:255] if isinstance(data, dict) else ''
        return 'accepted', uid, ''


class UniSmsProvider:
    name = 'unisms'

    def send(self, *, recipient, message, idempotency_key):
        if not unisms_available():
            return 'failed', '', 'UniSMS is not configured.'
        # Keep demo updates to one ASCII SMS part, with no links on Unisoft.
        if not message or not message.isascii() or len(message) > 160 or re.search(r'https?://|www\.', message, re.I):
            return 'failed', '', 'UniSMS demo messages must be 1-160 ASCII characters without links.'
        payload = json.dumps({
            'recipient': recipient, 'content': message,
            'sender_id': settings.UNISMS_SENDER_ID.strip(),
            'metadata': {'event_key': idempotency_key},
        }).encode('utf-8')
        authorization = base64.b64encode((settings.UNISMS_SECRET_KEY.strip() + ':').encode('utf-8')).decode('ascii')
        request = Request('https://unismsapi.com/api/sms', data=payload, method='POST', headers={
            'Authorization': 'Basic ' + authorization, 'Accept': 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'GraveTrak/1.0 (UniSMS integration)',
        })
        try:
            with build_opener(NoRedirect()).open(request, timeout=10) as response:
                result = json.loads(response.read(1024 * 1024))
        except HTTPError as exc:
            status = 'failed' if 400 <= exc.code < 500 and exc.code != 408 else 'unknown'
            return status, '', f'UniSMS HTTP {exc.code}. Check account credits, sender and recipient network in the provider dashboard.'
        except (URLError, TimeoutError, OSError, ValueError):
            return 'unknown', '', 'UniSMS outcome is unknown. Check the provider dashboard before retrying.'
        item = result.get('message') if isinstance(result, dict) else None
        if not isinstance(item, dict):
            return 'unknown', '', 'Unrecognized UniSMS response. Check the provider dashboard.'
        reference = item.get('reference_id')
        uid = reference[:255] if isinstance(reference, str) else ''
        if item.get('status') == 'failed':
            return 'failed', uid, 'UniSMS rejected the message. Check sender, recipient network, content and credits.'
        if item.get('status') in ('pending', 'retrying', 'sent') and uid:
            # Submission/sent status is not proof of handset delivery.
            return 'accepted', uid, ''
        return 'unknown', uid, 'UniSMS outcome is unknown. Check the provider dashboard before retrying.'
