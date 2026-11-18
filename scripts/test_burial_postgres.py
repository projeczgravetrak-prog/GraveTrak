"""Run focused tests in a uniquely named disposable local PostgreSQL database."""
import os
import uuid
os.environ['DJANGO_SETTINGS_MODULE'] = 'gravetrak_backend.settings'
os.environ['DB_ENGINE'] = 'postgresql'
from django.conf import settings
if settings.DATABASES['default'].get('HOST') not in ('localhost', '127.0.0.1', '::1'):
    raise SystemExit('This test runner requires local PostgreSQL.')
settings.DATABASES['default']['TEST'] = {'NAME': 'test_burial_' + uuid.uuid4().hex[:12]}
settings.BREVO_EMAIL_ENABLED = False
settings.PHILSMS_ENABLED = False
import django
django.setup()
from django.core.management import call_command
call_command('test', 'api.tests.test_burial_records', 'api.tests.test_application_assignment', 'api.tests.test_email_notifications',
             'api.tests.test_operations_reports', 'api.tests.test_staff_reports', interactive=False)
