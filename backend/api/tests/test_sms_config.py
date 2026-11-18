from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock
from django.conf import settings
from django.test import SimpleTestCase
from gravetrak_backend.sms_config import sms_settings, watch_sms_config


class SmsConfigTests(SimpleTestCase):
    def test_private_file_and_hosting_precedence_without_environment_leak(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / '.env.sms'
            path.write_text('\ufeff# local\nSMS_PROVIDER=unisms\nUNISMS_SECRET_KEY="local-key"\n'
                            'UNISMS_ENABLED=1\nUNISMS_SENDER_ID=Unisoft\nUNISMS_TEST_RECIPIENT=09123456789\n'
                            'DJANGO_SECRET_KEY=ignored\n', encoding='utf-8')
            env = {'UNISMS_ENABLED': '0', 'UNISMS_SECRET_KEY': 'hosting-key'}
            result = sms_settings(path, env)
            self.assertEqual(result['UNISMS_SECRET_KEY'], 'hosting-key')
            self.assertEqual(result['UNISMS_ENABLED'], '0')
            self.assertEqual(result['SMS_PROVIDER'], 'unisms')
            self.assertNotIn('DJANGO_SECRET_KEY', result)
            self.assertEqual(env, {'UNISMS_ENABLED': '0', 'UNISMS_SECRET_KEY': 'hosting-key'})
            path.write_text('UNISMS_SECRET_KEY=rotated-key', encoding='utf-8')
            self.assertEqual(sms_settings(path, {})['UNISMS_SECRET_KEY'], 'rotated-key')

    def test_missing_file_and_literals_are_not_evaluated(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / '.env.sms'
            self.assertEqual(sms_settings(path, {}), {})
            path.write_text("UNISMS_SECRET_KEY='$(not-a-command)'", encoding='utf-8')
            self.assertEqual(sms_settings(path, {})['UNISMS_SECRET_KEY'], '$(not-a-command)')

    def test_private_file_is_watched_by_development_server(self):
        reloader = Mock(extra_files=set())
        watch_sms_config(reloader)
        self.assertIn(settings.BASE_DIR / '.env.sms', reloader.extra_files)
