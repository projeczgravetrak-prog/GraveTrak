"""Cause analytics count confirmed current certificates, never OCR suggestions."""
from datetime import date, datetime, timezone as dt_timezone
import uuid

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialDocument, DeathCertificateReview, UserProfile
from api.offices.mayor.cause_analytics import CauseAnalyticsFilters, cause_of_death_analytics


URL = '/api/burial-applications/cause-of-death-analytics/'
TODAY = date(2026, 11, 16)
STAMP = datetime(2026, 11, 15, tzinfo=dt_timezone.utc)


@pytest.fixture
def analytics(db, monkeypatch):
    monkeypatch.setattr('api.offices.mayor.cause_analytics.timezone.localdate', lambda: TODAY)
    mayor = get_user_model().objects.create_user('analytics-mayor')
    UserProfile.objects.create(user=mayor, role='mayor')
    client = APIClient()
    client.force_authenticate(mayor)
    return client, mayor


def record(reference, cause='Example condition', *, death=date(2026, 3, 5), age=65, sex='F', birth=None,
           state='confirmed', status='pending_review', document_type='death_certificate'):
    app = BurialApplication.objects.create(application_id=reference, deceased_name='Private fixture name',
        applicant_name='Private applicant', applicant_address='Private address', status=status,
        deceased_date_of_death=death, deceased_date_of_birth=birth, deceased_age=age, deceased_gender=sex)
    document = BurialDocument(application=app, document_type=document_type, document_file='fixtures/certificate.pdf')
    BurialDocument.objects.bulk_create([document])  # No storage I/O or uploaded fixture needed by this read-only endpoint.
    if state != 'missing':
        DeathCertificateReview.objects.create(document=document,
            document_version=uuid.uuid4() if state == 'stale' else document.file_version,
            cause_of_death=cause if state != 'suggestion' else '',
            extracted_cause=cause if state == 'suggestion' else '',
            verified_at=None if state == 'suggestion' else STAMP)
    return app, document


def get(client, **params):
    response = client.get(URL, params)
    assert response.status_code == 200, response.data
    return response.data


def test_only_confirmed_current_death_certificates_enter_charts(analytics):
    client, _ = analytics
    record('CONFIRMED')
    record('SUGGESTED', state='suggestion')
    record('STALE', state='stale')
    record('MISSING', state='missing')
    record('UNKNOWN', cause='Not stated')
    record('CONTRACT', document_type='funeral_contract')
    _, empty = record('EMPTY-FILE')
    BurialDocument.objects.filter(pk=empty.pk).update(document_file='')
    result = get(client)
    assert result['summary'] == {
        'chart_records': 1, 'distinct_causes': 1, 'cohort_records': 7, 'confirmed': 1,
        'for_confirmation': 1, 'not_recorded': 5, 'coverage_percentage': 14.3,
        'missing_age': 0, 'missing_sex': 0,
    }
    assert result['top_causes'][0]['count'] == 1


def test_date_of_death_controls_months_and_closed_or_future_records_are_excluded(analytics):
    client, _ = analytics
    record('MARCH', death=date(2026, 3, 2))
    record('OCTOBER', death=date(2026, 10, 2))
    record('FUTURE', death=date(2026, 11, 17))
    record('CANCELLED', status='cancelled')
    record('REJECTED', status='rejected')
    record('PAST', death=date(2025, 12, 31))
    result = get(client)
    assert result['summary']['chart_records'] == 2
    assert result['available_years'] == [2026, 2025]
    rows = {row['key']: row for row in result['trend']['rows']}
    assert len(rows) == 11
    assert rows['2026-03']['total'] == rows['2026-10']['total'] == 1
    assert rows['2026-04']['total'] == rows['2026-11']['total'] == 0
    assert rows['2026-11']['partial'] is True
    assert rows['2026-10']['partial'] is False
    assert get(client, start_date='2025-12-15', end_date='2026-01-31')['summary']['chart_records'] == 1


def test_all_recorded_years_include_older_applications_and_keep_confirmation_rules(analytics):
    client, _ = analytics
    record('IMPORTED', death=date(2015, 1, 2), status='completed')
    record('WITHOUT-CAUSE', death=date(2016, 2, 1), status='completed', state='missing')
    record('CURRENT')
    record('REJECTED-OLD', death=date(2010, 5, 3), status='rejected')
    record('FUTURE', death=date(2026, 11, 17))

    result = get(client, period='all')
    assert result['filters']['start_date'] == '2015-01-02'
    assert result['filters']['end_date'] == TODAY.isoformat()
    assert result['summary']['cohort_records'] == 3
    assert result['summary']['chart_records'] == 2
    assert result['summary']['not_recorded'] == 1
    assert result['trend']['rows'][0]['total'] == 1
    assert get(client)['summary']['chart_records'] == 1


def test_shared_age_sex_cause_filters_and_actual_age_at_death(analytics):
    client, _ = analytics
    record('BIRTHDAY', birth=date(1960, 3, 6), age=99)  # Actual age 65, not the stale recorded age.
    record('MALE', sex='M')
    record('OTHER-CAUSE', cause='Different condition')
    record('BABY', age=0, sex='O')
    record('INVALID-DOB', birth=date(2027, 1, 1), age=65)
    record('MISSING-AGE', age=None, sex=None)
    result = get(client, cause='  EXAMPLE   CONDITION  ', age_group='60', sex='F')
    assert result['summary']['chart_records'] == 1
    assert result['summary']['cohort_records'] == 2  # Coverage covers age/sex even with a selected cause.
    assert result['filters']['cause'] == 'example condition'
    assert next(row for row in result['ages'] if row['key'] == '60')['count'] == 1
    assert get(client, age_group='unknown')['summary']['chart_records'] == 2
    assert get(client, age_group='0')['summary']['chart_records'] == 1
    assert get(client, sex='unknown')['summary']['chart_records'] == 1


def test_normalization_merges_case_whitespace_but_never_clinical_synonyms(analytics):
    client, _ = analytics
    for index, cause in enumerate(['Example condition', ' EXAMPLE  CONDITION ', 'EC', 'Other diagnosis']):
        record(f'WORDING-{index}', cause=cause)
    result = get(client)
    assert result['summary']['distinct_causes'] == 3
    assert result['top_causes'][0] == {'key': 'example condition', 'label': 'EXAMPLE CONDITION', 'count': 2, 'percentage': 50.0}
    assert sum(row['count'] for row in result['ages']) == 4
    assert sum(row['count'] for row in result['sexes']) == 4
    assert sum(row['total'] for row in result['trend']['rows']) == 4
    assert all(sum(row['values'].values()) == row['count'] for row in result['cause_by_sex'])


def test_chart_limits_account_for_omitted_causes_without_double_counting_documents(analytics):
    client, _ = analytics
    for index in range(12):
        app, _ = record(f'TOP-{index}', cause=f'Condition {index:02d}')
        BurialDocument.objects.create(application=app, document_type='funeral_contract')
    result = get(client)
    assert result['summary']['chart_records'] == 12
    assert len(result['trend']['series']) == 3 and result['trend']['other_records'] == 9
    assert len(result['top_causes']) == 10 and result['other_cause_records'] == 2
    assert len(result['cause_by_sex']) == 5 and result['other_sex_chart_records'] == 7


@pytest.mark.parametrize('params', [
    {'start_date': 'bad'}, {'end_date': '2026-11-17'},
    {'start_date': '2026-04-01', 'end_date': '2026-03-01'},
    {'start_date': '2015-01-01'}, {'sex': 'bad'}, {'age_group': '-1'}, {'cause': 'x' * 2001},
])
def test_invalid_filters_are_rejected(analytics, params):
    client, _ = analytics
    assert client.get(URL, params).status_code == 400


@pytest.mark.parametrize('role', ['user', 'planning', 'staff', None])
def test_other_roles_cannot_read_medical_aggregates(analytics, role):
    client, _ = analytics
    if role:
        user = get_user_model().objects.create_user('analytics-' + role)
        UserProfile.objects.create(user=user, role=role, permissions=['generate_reports'])
    else:
        user = None
    client.force_authenticate(user)
    assert client.get(URL).status_code in (401, 403)


def test_mayor_capability_is_enforced(analytics):
    client, mayor = analytics
    mayor.profile.permissions = ['manage_users']
    mayor.profile.save()
    assert client.get(URL).status_code == 403


def test_read_only_aggregate_is_private_has_no_personal_rows_and_uses_two_queries(analytics):
    client, _ = analytics
    for index in range(5):
        record(f'PRIVATE-{index}')
    before = list(DeathCertificateReview.objects.values())
    response = client.get(URL)
    assert response.status_code == 200
    assert 'no-store' in response['Cache-Control']
    assert 'private' in response['Cache-Control']
    assert not any(text in str(response.data) for text in ['Private fixture name', 'Private applicant', 'Private address', 'PRIVATE-'])
    assert list(DeathCertificateReview.objects.values()) == before
    filters = CauseAnalyticsFilters(data={})
    assert filters.is_valid()
    with CaptureQueriesContext(connection) as captured:
        result = cause_of_death_analytics(filters.validated_data)
    assert len(captured) == 2
    assert result['summary']['chart_records'] == 5


def test_empty_and_partially_selected_months_are_explicit(analytics):
    client, _ = analytics
    result = get(client, start_date='2026-03-15', end_date='2026-04-05')
    assert result['summary']['chart_records'] == 0
    assert result['summary']['coverage_percentage'] == 0
    assert len(result['trend']['rows']) == 2
    assert all(row['partial'] for row in result['trend']['rows'])
    assert result['trend']['series'] == []


def test_fresh_requests_include_new_confirmed_records_without_caching(analytics):
    client, _ = analytics
    assert get(client)['summary']['chart_records'] == 0
    record('NEW-APPLICATION')
    assert get(client)['summary']['chart_records'] == 1
    record('SECOND-APPLICATION', cause='Another condition')
    assert get(client)['summary']['chart_records'] == 2


def test_approval_today_keeps_a_confirmed_cause_in_its_actual_year_of_death(analytics):
    client, _ = analytics
    app, _ = record('EARLIER-DEATH', cause='Example historical condition', death=date(2024, 2, 14))
    app.status = 'slot_assigned'
    app.approved_at = STAMP
    app.save(update_fields=['status', 'approved_at'])
    assert get(client)['summary']['chart_records'] == 0
    historical = get(client, start_date='2024-01-01', end_date='2024-12-31')
    assert historical['summary']['chart_records'] == 1
    assert historical['top_causes'][0]['label'] == 'EXAMPLE HISTORICAL CONDITION'


def test_ten_year_window_includes_boundary_and_leap_day_records_without_losing_months(analytics):
    client, _ = analytics
    record('TEN-START', death=date(2016, 11, 16))
    record('TEN-LEAP', death=date(2020, 2, 29))
    record('TEN-END', death=TODAY)
    record('BEFORE-WINDOW', death=date(2016, 11, 15))
    result = get(client, start_date='2016-11-16', end_date='2026-11-16')
    assert result['summary']['chart_records'] == 3
    assert len(result['trend']['rows']) == 121  # Two partially selected edge months.
    months = {row['key']: row for row in result['trend']['rows']}
    assert months['2016-11']['total'] == months['2020-02']['total'] == months['2026-11']['total'] == 1
    assert months['2016-11']['partial'] and months['2026-11']['partial']
    assert sum(row['total'] for row in result['trend']['rows']) == 3


@pytest.mark.parametrize('start,end,valid', [
    ('2016-01-01', '2025-12-31', True),
    ('2016-11-16', '2026-11-16', True),
    ('2016-11-15', '2026-11-16', False),
    ('2014-02-28', '2024-02-29', True),
    ('2014-02-27', '2024-02-29', False),
    ('2016-02-29', '2026-02-28', True),
])
def test_ten_year_limit_is_calendar_based_and_handles_leap_days(analytics, start, end, valid):
    client, _ = analytics
    response = client.get(URL, {'start_date': start, 'end_date': end})
    assert response.status_code == (200 if valid else 400), response.data
