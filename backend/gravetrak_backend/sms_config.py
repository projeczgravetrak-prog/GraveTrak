"""Read backend-only SMS configuration without exporting or evaluating secrets."""
import os

KEYS = {
    'SMS_PROVIDER', 'UNISMS_ENABLED', 'UNISMS_SECRET_KEY', 'UNISMS_SENDER_ID',
    'UNISMS_TEST_RECIPIENT', 'PHILSMS_ENABLED', 'PHILSMS_API_TOKEN',
    'PHILSMS_SENDER_ID', 'PHILSMS_BASE_URL',
}


def sms_settings(path, environ=None):
    config = dict(os.environ if environ is None else environ)
    if path.is_file():
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            key, separator, value = line.partition('=')
            key, value = key.strip(), value.strip()
            if not separator or key not in KEYS:
                continue
            if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
                value = value[1:-1]
            config.setdefault(key, value)
    return {key: config[key] for key in KEYS if key in config}


def watch_sms_config(sender, **kwargs):
    from django.conf import settings
    sender.extra_files.add(settings.BASE_DIR / '.env.sms')
