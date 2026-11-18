"""Guard historical occupancy and exercise real ground-burial confirmation paths."""
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialPlot, BurialRecord, BurialVerificationEvent, Cemetery, ColumbariumSlot, Grave, Notification, UserProfile

pytestmark = pytest.mark.django_db


@pytest.fixture
def occupancy():
    staff = get_user_model().objects.create_user('verification-fixture-staff')
    UserProfile.objects.create(user=staff, role='staff')
    owner = get_user_model().objects.create_user('verification-fixture-owner')
    UserProfile.objects.create(user=owner)
    application = BurialApplication.objects.create(application_id='VERIFY-GUARD',
        deceased_name='Fixture Occupant', deceased_date_of_death=timezone.localdate() - timedelta(days=10),
        applicant_name='Fixture Applicant', submitted_by=owner, status='slot_assigned')
    niche = ColumbariumSlot.objects.create(id='VERIFY-GUARD-NICHE', section='Fixture Verification',
        floor=1, col=1, status='occupied', name='Fixture Occupant')
    record = BurialRecord.objects.create(niche=niche, application=application, is_legacy=True)
    client = APIClient()
    client.force_authenticate(staff)
    return client, application, niche, record


@pytest.mark.parametrize('case,expected', [
    ('missing_date', 'Enter the date'),
    ('date_and_unknown', 'A date applies only'),
    ('date_for_reservation', 'A date applies only'),
    ('missing_correction_reason', 'correction reason'),
    ('new_reservation', 'Use Confirm Burial'),
    ('downgrade_confirmed', 'A confirmed burial cannot be changed'),
    ('reconfirm', 'Use historical verification'),
    ('unverified', 'Verify this existing occupancy first'),
    ('maintenance', 'Complete maintenance'),
    ('released', 'no longer held'),
    ('cancelled', 'application is closed'),
    ('rejected', 'application is closed'),
])
def test_invalid_verification_preserves_record_location_and_application(occupancy, case, expected):
    client, application, niche, record = occupancy
    payload = dict(outcome='buried', actual_burial_date=str(timezone.localdate() - timedelta(days=2)),
                   notes='Checked the fixture register')
    action = 'verify'
    if case == 'missing_date':
        payload.pop('actual_burial_date')
    elif case == 'date_and_unknown':
        payload['date_unknown'] = True
    elif case == 'date_for_reservation':
        payload['outcome'] = 'reserved'
    elif case == 'missing_correction_reason':
        payload['notes'] = '   '
        record.verification = 'confirmed'
        record.actual_burial_date = timezone.localdate() - timedelta(days=3)
        record.verified_at = timezone.now()
    elif case == 'new_reservation':
        record.verification, record.is_legacy = 'reserved', False
    elif case in ('downgrade_confirmed', 'reconfirm'):
        record.verification = 'confirmed'
        record.actual_burial_date = timezone.localdate() - timedelta(days=3)
        record.verified_at = timezone.now()
        if case == 'downgrade_confirmed':
            payload['outcome'], payload['actual_burial_date'] = 'reserved', None
        else:
            action = 'confirm'
    elif case == 'unverified':
        action = 'confirm'
    elif case in ('maintenance', 'released'):
        niche.status = 'maintenance' if case == 'maintenance' else 'available'
        niche.save()
    elif case in ('cancelled', 'rejected'):
        application.status = case
        application.save()
    record.save()
    payload['expected_updated_at'] = record.updated_at.isoformat()
    before = (BurialRecord.objects.values().get(pk=record.pk),
              ColumbariumSlot.objects.values().get(pk=niche.pk),
              BurialApplication.objects.values().get(pk=application.pk),
              BurialVerificationEvent.objects.count(), Notification.objects.count())
    response = client.post(f'/api/burial-records/{record.pk}/{action}/', payload, format='json')
    assert response.status_code == 400, response.data
    assert expected in str(response.data)
    assert before == (BurialRecord.objects.values().get(pk=record.pk),
                      ColumbariumSlot.objects.values().get(pk=niche.pk),
                      BurialApplication.objects.values().get(pk=application.pk),
                      BurialVerificationEvent.objects.count(), Notification.objects.count())


@pytest.mark.parametrize('location,cemetery', [('Old Cemetery', 'old'), ('New Cemetery', 'new'), ('Fixture grounds', '')])
def test_ground_grave_confirmation_records_actual_location(occupancy, location, cemetery):
    client, application, _, record = occupancy
    record.delete()
    grave = Grave.objects.create(grave_id='VERIFY-GROUND', location=location,
                                 name=application.deceased_name, status='reserved')
    record = BurialRecord.objects.create(grave=grave, application=application, verification='reserved')
    response = client.post(f'/api/burial-records/{record.pk}/confirm/', dict(
        actual_burial_date=str(timezone.localdate() - timedelta(days=2)),
        expected_updated_at=record.updated_at.isoformat()), format='json')
    assert response.status_code == 200, response.data
    record.refresh_from_db()
    grave.refresh_from_db()
    assert record.burial_cemetery == cemetery
    assert record.burial_location == f'{location} [{grave.grave_id}]'
    assert grave.status == 'occupied'
    assert response.data['cemetery'] == cemetery
    assert response.data['location'] == record.burial_location
    assert response.data['notes'] == 'Burial confirmed by cemetery staff.'
    assert record.verification_events.get().notes == response.data['notes']


@pytest.mark.parametrize('outcome,date_unknown,expected', [
    ('buried', False, 'Occupancy verification recorded.'),
    ('buried', True, 'Occupancy verification recorded; actual burial date unknown.'),
    ('reserved', False, 'Assignment verified; burial has not yet taken place.'),
    ('unknown', False, 'Occupancy remains unverified; space remains unavailable.'),
])
@pytest.mark.parametrize('notes', [None, '', '   '])
def test_initial_verification_uses_an_accurate_default_and_retries_only_once(occupancy, outcome, date_unknown, expected, notes):
    client, application, _, record = occupancy
    payload = dict(outcome=outcome, date_unknown=date_unknown, expected_updated_at=record.updated_at.isoformat())
    if outcome == 'buried' and not date_unknown:
        payload['actual_burial_date'] = str(timezone.localdate() - timedelta(days=2))
    if notes is not None:
        payload['notes'] = notes
    url = f'/api/burial-records/{record.pk}/verify/'
    for _ in range(2):
        response = client.post(url, payload, format='json')
        assert response.status_code == 200, response.data
        assert response.data['notes'] == expected
    record.refresh_from_db()
    application.refresh_from_db()
    assert record.notes == expected
    assert record.verification_events.get().notes == expected
    if outcome in ('buried', 'reserved'):
        assert application.burial_notes == expected
    assert not Notification.objects.filter(application=application, notification_type='burial_completed').exists()


def test_staff_remarks_are_preserved_instead_of_the_automatic_message(occupancy):
    client, application, _, record = occupancy
    note = 'Checked the cemetery register; burial date confirmed.'
    response = client.post(f'/api/burial-records/{record.pk}/verify/', dict(
        outcome='buried', actual_burial_date=str(timezone.localdate() - timedelta(days=2)),
        notes=note, expected_updated_at=record.updated_at.isoformat()), format='json')
    assert response.status_code == 200, response.data
    record.refresh_from_db()
    application.refresh_from_db()
    assert record.notes == note
    assert record.verification_events.get().notes == note
    assert application.burial_notes == note


def test_legacy_plot_reservation_then_confirmation_updates_both_assignment_links(occupancy):
    client, application, _, record = occupancy
    record.delete()
    cemetery = Cemetery.objects.get(code='old')
    plot = BurialPlot.objects.create(cemetery=cemetery, plot_id='VERIFY-PLOT', section='Fixture',
        plot_number=1, status='occupied', occupied_by_application=application)
    record = BurialRecord.objects.create(plot=plot, application=application, is_legacy=True)
    url = f'/api/burial-records/{record.pk}/'
    response = client.post(url + 'verify/', dict(outcome='reserved', notes='Fixture register: awaiting burial',
        expected_updated_at=record.updated_at.isoformat()), format='json')
    assert response.status_code == 200, response.data
    plot.refresh_from_db()
    assert plot.status == 'reserved'
    assert plot.assigned_to_id == application.pk
    assert plot.occupied_by_application_id is None
    assert not Notification.objects.filter(application=application, notification_type='burial_completed').exists()
    record.refresh_from_db()
    response = client.post(url + 'confirm/', dict(actual_burial_date=str(timezone.localdate()),
        expected_updated_at=record.updated_at.isoformat()), format='json')
    assert response.status_code == 200, response.data
    plot.refresh_from_db()
    application.refresh_from_db()
    record.refresh_from_db()
    assert plot.status == 'occupied'
    assert plot.assigned_to_id is None
    assert plot.occupied_by_application_id == application.pk
    assert application.status == 'completed'
    assert record.burial_cemetery == 'old'
    assert record.burial_location == plot.plot_id
    assert record.verification_events.count() == 2
    assert Notification.objects.filter(application=application, notification_type='burial_completed').count() == 1
