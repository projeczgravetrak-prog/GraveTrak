from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialRecord, BurialVerificationEvent, ColumbariumSlot, Notification, UserProfile

pytestmark = pytest.mark.django_db


@pytest.fixture
def sex_record():
    staff = get_user_model().objects.create_user('sex-details-staff')
    UserProfile.objects.create(user=staff, role='staff')
    slot = ColumbariumSlot.objects.create(id='SEX-DETAILS', section='Fixture', floor=1, col=1,
                                         status='occupied', name='Historical fixture')
    record = BurialRecord.objects.create(niche=slot, is_legacy=True, verification='confirmed',
        actual_burial_date=timezone.localdate() - timedelta(days=2), verified_by=staff,
        verified_at=timezone.now(), notes='Original occupancy verification.')
    client = APIClient()
    client.force_authenticate(staff)
    return client, staff, slot, record


def payload(record, **extra):
    return dict(deceased_gender='F', source='Cemetery register, page 12, entry 34.',
                expected_updated_at=record.updated_at.isoformat(), **extra)


@pytest.mark.parametrize('sex', ['M', 'F', 'O'])
def test_verified_sex_reaches_analytics_and_history_without_changing_burial(sex_record, sex):
    client, staff, slot, record = sex_record
    before = BurialRecord.objects.values().get(pk=record.pk)
    request = payload(record); request['deceased_gender'] = sex
    response = client.post(f'/api/burial-records/{record.pk}/sex-details/', request, format='json')
    assert response.status_code == 200, response.data
    assert response.data['deceased_gender'] == sex
    assert response.data['deceased_gender_source'] == 'cemetery_record'
    history = response.data['history'][0]
    assert history['action'] == 'sex_details'
    assert history['previous'] == {'deceased_gender': None}
    assert history['result'] == {'deceased_gender': sex}
    assert history['notes'] == request['source']
    assert history['actor'] == staff.username
    after = BurialRecord.objects.values().get(pk=record.pk)
    for values in (before, after):
        values.pop('deceased_gender'); values.pop('updated_at')
    assert before == after
    slot.refresh_from_db(); assert slot.status == 'occupied'
    assert BurialApplication.objects.count() == 0
    assert Notification.objects.count() == 0
    listed = client.get('/api/burial-records/').data
    assert listed[0]['deceased_gender'] == sex


@pytest.mark.parametrize('changes', [
    {'deceased_gender': ''}, {'deceased_gender': 'unknown'}, {'deceased_gender': None},
    {'source': ''}, {'source': '   '}, {'source': None}, {'source': 'x' * 3001},
    {'expected_updated_at': 'invalid'},
])
def test_invalid_sex_or_missing_source_cannot_change_a_record(sex_record, changes):
    client, _, _, record = sex_record
    request = payload(record); request.update(changes)
    before = BurialRecord.objects.values().get(pk=record.pk)
    response = client.post(f'/api/burial-records/{record.pk}/sex-details/', request, format='json')
    assert response.status_code == 400, response.data
    assert BurialRecord.objects.values().get(pk=record.pk) == before
    assert BurialVerificationEvent.objects.count() == 0


def test_retries_record_one_event_and_stale_corrections_are_rejected(sex_record):
    client, _, _, record = sex_record
    request = payload(record)
    url = f'/api/burial-records/{record.pk}/sex-details/'
    for _ in range(2):
        assert client.post(url, request, format='json').status_code == 200
    assert record.verification_events.count() == 1
    request['deceased_gender'] = 'M'
    response = client.post(url, request, format='json')
    assert response.status_code == 400
    record.refresh_from_db(); assert record.deceased_gender == 'F'
    assert record.verification_events.count() == 1


@pytest.mark.parametrize('role', ['mayor', 'planning', 'user', None])
def test_only_cemetery_staff_can_complete_sex_details(sex_record, role):
    client, _, _, record = sex_record
    if role:
        user = get_user_model().objects.create_user('sex-other-' + role)
        UserProfile.objects.create(user=user, role=role)
        client.force_authenticate(user)
    else:
        client.force_authenticate(user=None)
    response = client.post(f'/api/burial-records/{record.pk}/sex-details/', payload(record), format='json')
    assert response.status_code in (401, 403)
    record.refresh_from_db(); assert record.deceased_gender == ''
    assert record.verification_events.count() == 0


@pytest.mark.parametrize('existing_sex,expected_status', [('M', 400), (None, 200)])
def test_application_sex_remains_authoritative_and_missing_sex_can_be_completed(sex_record, existing_sex, expected_status):
    client, _, _, record = sex_record
    application = BurialApplication.objects.create(application_id='SEX-LINKED', deceased_name='Fixture',
        applicant_name='Fixture', deceased_date_of_death=timezone.localdate() - timedelta(days=4),
        deceased_gender=existing_sex, status='completed')
    record.application = application; record.save()
    response = client.post(f'/api/burial-records/{record.pk}/sex-details/', payload(record), format='json')
    assert response.status_code == expected_status, response.data
    application.refresh_from_db(); assert application.deceased_gender == existing_sex
    assert application.status == 'completed'
    if expected_status == 200:
        assert response.data['deceased_gender'] == 'F'
        assert response.data['deceased_gender_source'] == 'cemetery_record'
    else:
        detail = client.get(f'/api/burial-records/{record.pk}/').data
        assert detail['deceased_gender'] == 'M'
        assert detail['deceased_gender_source'] == 'application'
