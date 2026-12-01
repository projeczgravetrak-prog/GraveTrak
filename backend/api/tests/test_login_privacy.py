from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
from types import ModuleType

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from api.models import BurialApplication, BurialDocument, UserProfile


class LoginPrivacyTests(APITestCase):
    password = 'Fixture-Password!24'

    def setUp(self):
        self.owner = self.make_account('owner', 'user')
        self.other = self.make_account('other', 'user')
        self.staff = self.make_account('staff', 'staff')
        self.cpdo = self.make_account('cpdo', 'planning')
        self.mayor = self.make_account('mayor', 'mayor')
        self.application = BurialApplication.objects.create(application_id='PRIVACY-FIXTURE',
            submitted_by=self.owner, deceased_name='Fixture Deceased', deceased_date_of_death=timezone.localdate(),
            applicant_name='Fixture Applicant', applicant_contact_email='fixture-private@example.test')
        self.document = BurialDocument.objects.create(application=self.application, document_type='valid_id',
            document_file=SimpleUploadedFile('fixture.pdf', b'%PDF-fixture', content_type='application/pdf'))
        self.detail = f'/api/burial-applications/{self.application.pk}/'
        self.download = f'/api/burial-documents/{self.document.pk}/download/'

    def make_account(self, name, role):
        user = get_user_model().objects.create_user(f'{name}@example.test', password=self.password)
        UserProfile.objects.update_or_create(user=user, defaults={'role': role})
        return user

    def login(self, user, password=None, **extra):
        return self.client.post('/api/login/', {'email': user.username, 'password': password or self.password},
                                format='json', **extra)

    def test_login_roles_and_logout_revokes_the_token(self):
        for user, role in ((self.owner, 'user'), (self.staff, 'staff'), (self.cpdo, 'planning'), (self.mayor, 'mayor')):
            with self.subTest(role=role):
                self.assertEqual(self.login(user, 'Incorrect-fixture-password').status_code, 401)
                response = self.login(user, HTTP_AUTHORIZATION='Token expired-fixture-token')
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data['user']['role'], role)
                self.assertIn('no-store', response['Cache-Control'])
                header = {'HTTP_AUTHORIZATION': 'Token ' + response.data['token']}
                self.assertEqual(self.client.get('/api/profile/', **header).data['role'], role)
                self.assertEqual(self.client.post('/api/logout/', **header).status_code, 200)
                self.assertEqual(self.client.get('/api/profile/', **header).status_code, 401)

    def test_django_staff_flag_does_not_grant_an_office_role(self):
        account = get_user_model().objects.create_user('site-staff@example.test', password=self.password, is_staff=True)
        self.assertEqual(self.login(account).data['user']['role'], 'user')

    def test_only_the_owner_citizen_sees_application_and_contact_details(self):
        self.assertEqual(self.client.get(self.detail).status_code, 401)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get('/api/burial-applications/').data, [])
        self.assertEqual(self.client.get(self.detail).status_code, 404)
        self.assertEqual(self.client.get('/api/users/').status_code, 403)
        self.client.force_authenticate(self.owner)
        response = self.client.get(self.detail)
        self.assertEqual(response.data['applicant_contact_email'], 'fixture-private@example.test')
        self.assertIn('no-store', response['Cache-Control'])

    def test_download_requires_owner_or_mayors_office_and_is_not_cached(self):
        self.assertEqual(self.client.get(self.download).status_code, 401)
        for account in (self.other, self.staff, self.cpdo):
            self.client.force_authenticate(account)
            self.assertEqual(self.client.get(self.download).status_code, 404)
        for account in (self.owner, self.mayor):
            self.client.force_authenticate(account)
            response = self.client.get(self.download)
            self.assertEqual(response.status_code, 200)
            self.assertIn('no-store', response['Cache-Control'])
            self.assertEqual(b''.join(response.streaming_content), b'%PDF-fixture')

    def test_private_uploads_are_never_served_as_static_media_in_debug(self):
        with TemporaryDirectory() as directory:
            filename = Path(directory) / self.document.document_file.name
            filename.parent.mkdir(parents=True)
            filename.write_bytes(b'%PDF-fixture')
            with override_settings(DEBUG=True, MEDIA_ROOT=directory):
                debug_urlconf = ModuleType('debug_gravetrak_urls')
                debug_urlconf.urlpatterns = runpy.run_path(str(settings.BASE_DIR / 'gravetrak_backend/urls.py'))['urlpatterns']
                with override_settings(ROOT_URLCONF=debug_urlconf):
                    self.assertEqual(self.client.get('/media/' + self.document.document_file.name).status_code, 404)
