import importlib.util
import json
from unittest.mock import patch
from uuid import uuid4
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APITestCase

from api.models import Application, BurialApplication, BurialDocument, ColumbariumSlot, FamilyCompositionMember, Grave, UserProfile
from api.offices.cemetery.serializers import GraveSerializer
from api.offices.cpdo.serializers import ColumbariumSlotSerializer
from api.shared.serializers import ApplicationSerializer, FamilyCompositionMemberSerializer
from api.shared.title_case import MODEL_TITLE_CASE_FIELDS, title_case

ROOT = Path(__file__).resolve().parents[3]
User = get_user_model()


class TitleCaseRulesTests(SimpleTestCase):
    def test_shared_examples_and_idempotence(self):
        examples = json.loads((ROOT / 'frontend/src/utils/shared/titleCase.examples.json').read_text(encoding='utf-8'))
        for original, kind, expected in examples:
            with self.subTest(original=original):
                self.assertEqual(title_case(original, kind), expected)
                self.assertEqual(title_case(expected, kind), expected)
                if isinstance(original, str):
                    self.assertEqual(original.casefold(), expected.casefold())

    def test_allowlist_excludes_identifiers_credentials_map_aliases_and_history(self):
        selected = {field for fields in MODEL_TITLE_CASE_FIELDS.values() for field in fields}
        self.assertTrue({'deceased_name', 'applicant_address', 'name'}.issubset(selected))
        self.assertFalse(selected & {'email', 'username', 'password', 'application_id', 'grave_id', 'plot_id',
                                     'section', 'zone_code', 'geometry', 'status', 'notes', 'burial_location'})
        self.assertFalse(set(MODEL_TITLE_CASE_FIELDS) & {'api.CemeterySection', 'api.OfficeAuditEvent',
                                                       'api.StatusAuditLog', 'api.CemeteryPathway'})


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False,
    STORAGES={'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
              'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'}})
class TitleCaseAPITests(APITestCase):
    def setUp(self):
        self.citizen = User.objects.create_user('case-citizen@example.test', email='case-citizen@example.test', password='Original-Password!38')
        UserProfile.objects.create(user=self.citizen, role='user', contact_number='09123456789')
        self.mayor = User.objects.create_user('case-mayor@example.test')
        UserProfile.objects.create(user=self.mayor, role='mayor')

    def test_registration_formats_names_but_password_and_login_still_work(self):
        password = 'SomeMixed-Password!38'
        response = self.client.post('/api/register/', {'email': 'new-case@example.test', 'password': password,
            'first_name': 'juan j.p.', 'last_name': 'DELA CRUZ III'}, format='json')
        self.assertIn(response.status_code, (200, 201), response.data)
        user = User.objects.get(username='new-case@example.test')
        self.assertEqual((user.first_name, user.last_name), ('Juan J.P.', 'Dela Cruz III'))
        self.assertTrue(user.check_password(password))
        self.assertEqual(self.client.post('/api/login/', {'email': user.email, 'password': password}, format='json').status_code, 200)

    def test_self_profile_formats_selected_names_only(self):
        self.client.force_authenticate(self.citizen)
        password_hash = self.citizen.password
        response = self.client.patch('/api/profile/', {'first_name': 'maria', 'last_name': 'McDonald de la Cruz',
            'contact_number': '09123456789'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.citizen.refresh_from_db()
        self.assertEqual((self.citizen.first_name, self.citizen.last_name), ('Maria', 'McDonald de la Cruz'))
        self.assertEqual(self.citizen.password, password_hash)
        self.assertEqual(self.citizen.email, 'case-citizen@example.test')
        self.assertEqual(self.citizen.profile.role, 'user')

    def test_mayor_user_create_and_edit_keep_permissions_and_identity(self):
        self.client.force_authenticate(self.mayor)
        response = self.client.post('/api/users/', {'email': 'case-staff@example.test', 'password': 'Secure-Mixed-Pass!38',
            'first_name': 'JUAN', 'last_name': 'santos jr.', 'role': 'staff'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        user = User.objects.get(pk=response.data['id'])
        self.assertEqual((user.first_name, user.last_name, user.profile.role), ('Juan', 'Santos Jr.', 'staff'))
        response = self.client.patch(f'/api/users/{user.pk}/', {'first_name': 'pedro', 'last_name': 'DeLeon'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        user.refresh_from_db()
        self.assertEqual((user.first_name, user.last_name), ('Pedro', 'DeLeon'))
        self.assertEqual(user.username, 'case-staff@example.test')
        self.assertTrue(user.check_password('Secure-Mixed-Pass!38'))

    def application_payload(self):
        data = dict(deceased_name="JUAN O'NEILL III", deceased_date_of_birth='1970-01-01',
                    place_of_birth='lucena city, quezon', deceased_date_of_death='2020-01-01',
                    deceased_gender='M', applicant_name='maria santos', applicant_relationship='child',
                    applicant_contact_email='Contact@example.test', applicant_contact_phone='09123456789',
                    applicant_address='123-B mabini st., lucena city', client_age=40, client_gender='F',
                    client_civil_status='single', client_educational_attainment='college graduate',
                    client_occupation='OFW', client_income='Prefer not to disclose',
                    client_address='block 5A, brgy. uno', funeral_home='st. jude funeral homes',
                    family_members=json.dumps([{'name': 'anne-marie santos', 'age': 20, 'sex': 'F',
                                                'civil_status': 'single', 'relationship': 'daughter'}]))
        for key in ('funeral_contract', 'death_certificate', 'deceased_valid_id', 'valid_id', 'indigency', 'list_permit'):
            data[key] = SimpleUploadedFile(key + '.pdf', b'%PDF test', content_type='application/pdf')
        return data

    def test_real_multipart_application_formats_nested_family_and_keeps_enum_values(self):
        self.client.force_authenticate(self.citizen)
        response = self.client.post('/api/burial-applications/', self.application_payload(), format='multipart')
        self.assertEqual(response.status_code, 201, response.data)
        app = BurialApplication.objects.get(submitted_by=self.citizen)
        self.assertEqual(app.deceased_name, "Juan O'Neill III")
        self.assertEqual(app.applicant_name, 'Maria Santos')
        self.assertEqual(app.applicant_address, '123-B Mabini St., Lucena City')
        self.assertEqual(app.client_address, 'Block 5A, Brgy. Uno')
        self.assertEqual(app.funeral_home, 'St. Jude Funeral Homes')
        self.assertEqual((app.deceased_gender, app.applicant_relationship, app.applicant_contact_email), ('M', 'child', 'Contact@example.test'))
        self.assertEqual(app.client_income, 'Prefer not to disclose')
        self.assertEqual((app.family_members.get().name, app.family_members.get().relationship), ('Anne-Marie Santos', 'Daughter'))
        self.assertEqual(app.documents.count(), 6)
        for document in app.documents.all():
            self.assertEqual(document.file_name, document.document_type + '.pdf')
            self.assertEqual(document.mime_type, 'application/pdf')
            self.assertEqual(document.file_size, len(b'%PDF test'))
            with document.document_file.open('rb') as stored:
                self.assertEqual(stored.read(), b'%PDF test')

    def test_retry_reuses_saved_application_and_receipt_is_owner_scoped(self):
        key = str(uuid4())
        url = '/api/burial-applications/'
        status_url = url + 'submission-status/'
        self.client.force_authenticate(self.citizen)
        self.assertEqual(self.client.get(status_url, {'key': key}).status_code, 404)
        first = self.client.post(url, {**self.application_payload(), 'submission_key': key}, format='multipart')
        self.assertEqual(first.status_code, 201, first.data)
        with patch('api.citizen.serializers.save_application_documents') as upload:
            retry = self.client.post(url, {**self.application_payload(), 'submission_key': key}, format='multipart')
            upload.assert_not_called()
        self.assertEqual(retry.status_code, 201, retry.data)
        reference = first.data['application_id']
        self.assertEqual(retry.data['application_id'], reference)
        self.assertEqual(BurialApplication.objects.filter(submitted_by=self.citizen).count(), 1)
        self.assertEqual(self.client.get(status_url, {'key': key}).data, {'application_id': reference})
        self.client.force_authenticate(self.mayor)
        self.assertEqual(self.client.get(status_url, {'key': key}).status_code, 404)

    def test_application_rolls_back_and_removes_staged_files_when_save_fails(self):
        from api.models import BurialDocument

        storage = BurialDocument._meta.get_field('document_file').storage
        self.client.force_authenticate(self.citizen)
        with (
            patch.object(storage, 'delete', wraps=storage.delete) as deleted,
            patch('api.shared.workflow.NotificationEngine.send_status_notification',
                  side_effect=RuntimeError('Fixture notification failure')),
            self.assertRaisesRegex(RuntimeError, 'Fixture notification failure'),
        ):
            self.client.post('/api/burial-applications/', self.application_payload(), format='multipart')

        self.assertFalse(BurialApplication.objects.filter(submitted_by=self.citizen).exists())
        self.assertEqual(deleted.call_count, 6)
        self.assertTrue(all(not storage.exists(call.args[0]) for call in deleted.call_args_list))

    def test_legacy_and_occupant_serializers_keep_codes_notes_dates_and_guards(self):
        serializer = GraveSerializer(data={'grave_id': 'old-A_01', 'name': 'juan santos',
            'dates': '1900 - 1980', 'location': 'OLD-A_01', 'notes': 'leave THIS prose alone'})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        grave = serializer.save()
        self.assertEqual(grave.name, 'Juan Santos')
        self.assertEqual((grave.grave_id, grave.location, grave.notes), ('old-A_01', 'OLD-A_01', 'leave THIS prose alone'))
        slot = ColumbariumSlot.objects.create(id='old-A-F1-C9901', section='Section A', floor=1, col=9901, status='available')
        serializer = ColumbariumSlotSerializer(slot, data={'name': 'pedro reyes'}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        slot = serializer.save()
        self.assertEqual(slot.name, 'Pedro Reyes')
        self.assertEqual((slot.pk, slot.section), ('old-A-F1-C9901', 'Section A'))
        serializer = ApplicationSerializer(data={'id': 'app-test', 'name': 'maria', 'applicant': 'pedro', 'submitted': 'raw-date', 'status': 'Review'})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        item = serializer.save()
        self.assertEqual((item.pk, item.name, item.applicant, item.submitted), ('app-test', 'Maria', 'Pedro', 'raw-date'))
        # Existing occupied-record validation must still reject replacing a name.
        slot.status = 'occupied'; slot.save()
        from api.offices.cemetery.burial_records import track_legacy_occupancy
        track_legacy_occupancy(slot)
        slot = ColumbariumSlot.objects.get(pk=slot.pk)
        blocked = ColumbariumSlotSerializer(slot, data={'name': 'different person'}, partial=True)
        self.assertFalse(blocked.is_valid())


class TitleCaseCleanupTests(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        spec = importlib.util.spec_from_file_location('normalize_title_case', ROOT / 'scripts/normalize_title_case.py')
        cls.cleanup = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.cleanup)

    def test_preview_is_read_only_apply_preserves_every_other_field_and_restore_is_exact(self):
        user = User.objects.create_user('CaseSensitive-ID', email='CaseEmail@example.test', first_name='JUAN', last_name='santos', password='Do-Not-Change!38')
        UserProfile.objects.create(user=user, role='planning')
        app = BurialApplication.objects.create(application_id='Mixed-CASE_123', deceased_name='MARIA SANTOS',
            applicant_name='PEDRO', deceased_date_of_death='2020-01-01', applicant_address='brgy. uno',
            submitted_by=user, burial_location='old-A_01', burial_notes='keep THIS exactly')
        original_user = User.objects.values().get(pk=user.pk)
        original_app = BurialApplication.objects.values().get(pk=app.pk)
        plan = self.cleanup.preview()
        self.assertEqual(User.objects.values().get(pk=user.pk), original_user)
        self.assertEqual(BurialApplication.objects.values().get(pk=app.pk), original_app)
        self.assertGreaterEqual(plan['records'], 2)
        result = self.cleanup.apply_plan(plan)
        self.assertTrue(result['protected_data_unchanged'])
        user.refresh_from_db(); app.refresh_from_db()
        self.assertEqual((user.first_name, app.deceased_name, app.applicant_address), ('Juan', 'Maria Santos', 'Brgy. Uno'))
        for model, item, original in ((User, user, original_user), (BurialApplication, app, original_app)):
            allowed = MODEL_TITLE_CASE_FIELDS[model._meta.label]
            after = model.objects.values().get(pk=item.pk)
            self.assertEqual({k: v for k, v in original.items() if k not in allowed}, {k: v for k, v in after.items() if k not in allowed})
        self.assertTrue(user.check_password('Do-Not-Change!38'))
        self.assertEqual(self.cleanup.preview()['records'], 0)
        self.cleanup.apply_plan(plan, restore=True)
        self.assertEqual(User.objects.values().get(pk=user.pk), original_user)
        self.assertEqual(BurialApplication.objects.values().get(pk=app.pk), original_app)

    def test_stale_preview_and_restore_refuse_without_partial_updates(self):
        first = User.objects.create_user('first', first_name='maria')
        last = User.objects.create_user('last', first_name='pedro')
        plan = self.cleanup.preview()
        User.objects.filter(pk=last.pk).update(first_name='Changed By User')
        with self.assertRaises(RuntimeError):
            self.cleanup.apply_plan(plan)
        first.refresh_from_db()
        self.assertEqual(first.first_name, 'maria')
        User.objects.filter(pk=last.pk).update(first_name='pedro')
        self.cleanup.apply_plan(plan)
        User.objects.filter(pk=last.pk).update(first_name='Edited Later')
        with self.assertRaises(RuntimeError):
            self.cleanup.apply_plan(plan, restore=True)
        first.refresh_from_db()
        self.assertEqual(first.first_name, 'Maria')
