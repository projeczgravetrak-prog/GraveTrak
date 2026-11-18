"""Invalid citizen submissions must return useful errors without partial records."""
import json
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialDocument, EmailOutbox, FamilyCompositionMember, Notification, UserProfile

pytestmark = pytest.mark.django_db


@pytest.fixture
def submission():
    owner = get_user_model().objects.create_user('validation-owner', email='owner@example.test')
    UserProfile.objects.create(user=owner)
    client = APIClient()
    client.force_authenticate(owner)
    today = timezone.localdate()
    payload = dict(deceased_name='Fixture Person', deceased_date_of_birth='1950-01-01',
        place_of_birth='Fixture City', deceased_date_of_death=str(today - timedelta(days=10)),
        deceased_gender='M', applicant_name='Fixture Applicant', applicant_relationship='child',
        applicant_contact_email=owner.email, applicant_contact_phone='09123456789',
        applicant_address='Fixture address', funeral_home='Fixture Funeral Home', client_age=30,
        client_gender='F', client_civil_status='Single', client_educational_attainment='College',
        client_occupation='Employee', client_income='10000', client_address='Fixture address')
    for kind in BurialDocument.required_document_types():
        payload[kind] = SimpleUploadedFile(kind + '.pdf', b'%PDF fixture', content_type='application/pdf')
    return client, payload


def assert_rejected_without_writes(client, payload, field):
    models = (BurialApplication, BurialDocument, FamilyCompositionMember, Notification, EmailOutbox)
    before = [model.objects.count() for model in models]
    response = client.post('/api/burial-applications/', payload, format='multipart')
    assert response.status_code == 400, response.data
    assert field in response.data, response.data
    assert [model.objects.count() for model in models] == before
    return response


@pytest.mark.parametrize('field', BurialDocument.required_document_types())
def test_each_required_document_is_enforced(submission, field):
    client, payload = submission
    del payload[field]
    response = assert_rejected_without_writes(client, payload, 'documents')
    assert field in str(response.data['documents'])


@pytest.mark.parametrize('value', ['{broken json', '{}', 'null', '123'])
def test_family_composition_requires_a_json_list(submission, value):
    client, payload = submission
    payload['family_members'] = value
    assert_rejected_without_writes(client, payload, 'family_members')


@pytest.mark.parametrize('field', ['client_age', 'family_members'])
def test_impossible_client_and_family_ages_are_rejected(submission, field):
    client, payload = submission
    payload[field] = 131 if field == 'client_age' else json.dumps([{'name': 'Fixture Member', 'age': 131}])
    response = assert_rejected_without_writes(client, payload, field if field == 'client_age' else 'non_field_errors')
    assert 'Age must be between 0 and 130.' in str(response.data)


@pytest.mark.parametrize('case,field', [
    ('future_death', 'deceased_date_of_death'),
    ('future_birth', 'deceased_date_of_birth'),
    ('birth_after_death', 'deceased_date_of_birth'),
    ('placeholder_funeral_home', 'funeral_home'),
])
def test_dates_and_funeral_home_are_validated(submission, case, field):
    client, payload = submission
    today = timezone.localdate()
    payload[field] = {
        'future_death': str(today + timedelta(days=2)),
        'future_birth': str(today + timedelta(days=2)),
        'birth_after_death': str(today - timedelta(days=1)),
        'placeholder_funeral_home': 'Others',
    }[case]
    assert_rejected_without_writes(client, payload, field)
