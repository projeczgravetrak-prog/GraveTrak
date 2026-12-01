"""Forecast fixtures are synthetic and never mixed with application records."""
from datetime import date, datetime, timezone as dt_timezone
from unittest.mock import patch
import uuid
import json
import math

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialDocument, DeathCertificateReview, UserProfile
from api.offices.mayor import cause_forecasting_engine
from api.offices.mayor.cause_forecasting import (
    aggregate_history, forecast_report, month_add, leading_forecast_cause, synthetic_demo_fixture,
)
from api.offices.mayor.cause_forecast_models import (
    MODEL_CONFIG, REAL_MODELS, fit_predict, interval_bounds_are_ordered,
)
from api.offices.mayor.cause_forecast_backtest import fit_candidate
from api.offices.mayor.cause_forecasting_engine import analyze_series, error_metrics, validate_forecast_model

TODAY = date(2026, 11, 21)
STAMP = datetime(2026, 11, 20, tzinfo=dt_timezone.utc)
PREFIX = '/api/burial-applications/cause-of-death-'


def row(index, death, cause='Example condition', **updates):
    version = uuid.UUID(int=1)
    return {'pk': index, 'status': 'completed', 'deceased_name': f'Fixture person {index}',
        'deceased_date_of_birth': None, 'deceased_date_of_death': death,
        'certificate__document_file': 'fixtures/certificate.pdf', 'certificate__file_version': version,
        'certificate__cause_review__document_version': version,
        'certificate__cause_review__verified_at': STAMP,
        'certificate__cause_review__cause_of_death': cause,
        'certificate__cause_review__extracted_cause': '', **updates}


def history_series(values, frequency='monthly', category='example condition'):
    bins = []
    for index, value in enumerate(values):
        period = month_add(date(2010, 1, 1), index).strftime('%Y-%m') if frequency == 'monthly' else str(2000 + index)
        bins.append({'period': period, 'total': value, 'causes': {category: value}, 'partial': False})
    return {'monthly': bins if frequency == 'monthly' else [], 'yearly': bins if frequency != 'monthly' else []}


def test_aggregation_normalizes_conservatively_and_preserves_original_rows():
    rows = [row(1, date(2023, 2, 4), '  EXAMPLE   condition '), row(2, date(2023, 2, 6)),
        row(3, date(2023, 4, 1), 'EC'), row(4, date(2026, 11, 1), 'Unknown')]
    original = [dict(item) for item in rows]
    result = aggregate_history(rows, TODAY)
    assert rows == original
    assert result['quality']['eligible_records'] == 4
    assert result['quality']['confirmed'] == 3
    assert result['causes'][0] == {'key': 'example condition', 'label': 'EXAMPLE CONDITION', 'count': 2}
    assert result['causes'][1]['key'] == 'ec'
    months = {item['period']: item for item in result['monthly']}
    assert months['2023-03']['total'] == 0
    assert months['2023-02']['partial'] and months['2026-11']['partial']
    assert not months['2023-03']['partial']
    assert result['yearly'][-1]['yoy_change_percentage'] is None


def test_missing_invalid_future_closed_stale_and_ambiguous_duplicates():
    rows = [row(1, None), row(2, 'bad'), row(3, date(2026, 11, 22)),
        row(4, date(2025, 1, 1), status='cancelled'),
        row(5, date(2025, 1, 1), deceased_date_of_birth=date(2025, 2, 1)),
        row(6, date(2025, 2, 1), deceased_name=' SAME Name '),
        row(7, date(2025, 2, 1), deceased_name='same name'),
        row(8, date(2025, 3, 1), **{'certificate__cause_review__document_version': uuid.uuid4()}),
        row(9, date(2025, 3, 2), **{'certificate__cause_review__verified_at': None}),
        row(10, date(1800, 1, 1))]
    rows.append(rows[-2])  # Join duplication never adds an application.
    result = aggregate_history(rows, TODAY)
    quality = result['quality']
    assert quality['invalid_or_missing_dates'] == 3
    assert quality['future_dates'] == quality['closed_records'] == quality['outside_analysis_window'] == 1
    assert quality['possible_duplicate_records'] == 2
    assert quality['duplicate_join_rows'] == 1
    assert quality['eligible_records'] == quality['not_recorded'] == 2
    assert result['causes'] == []


def test_unknown_causes_still_enter_total_but_not_category():
    history = aggregate_history([row(1, date(2024, 1, 1), 'n/a'), row(2, date(2024, 2, 1), '')], TODAY)
    assert history['quality']['eligible_records'] == 2
    assert history['causes'] == []


@pytest.mark.parametrize('values', [[], [0] * 100, [1] * 10, [50] + [0] * 60])
def test_empty_short_zero_and_sparse_history_produce_no_forecast(values):
    result = analyze_series(history_series(values), '', 1)
    assert result['status'] == 'insufficient_data'
    assert result['forecast'] == [] and result['model'] is None


def test_actual_error_metrics_and_zero_denominator():
    metrics = error_metrics([0, 2, 4], [1, 2, 2])
    assert metrics['mae'] == 1
    assert metrics['rmse'] == pytest.approx((5 / 3) ** .5)
    assert metrics['wape_percentage'] == 50
    assert error_metrics([0, 2, 4], [1, 2, 2], mase_scale=2)['mase'] == .5
    assert error_metrics([0, 0], [1, 1])['wape_percentage'] is None


def test_moving_average_uses_disjoint_chronological_blocks():
    values = list(range(1, 13)) * 7
    periods = [str(index) for index in range(len(values))]
    result = validate_forecast_model(values, periods, 'monthly', 1, key='moving_average')
    assert result['key'] == 'moving_average'
    assert result['forecast_fit']['point'] == [6.5] * 12
    assert result['validation']['metrics']['mae'] == 3
    assert result['validation']['folds'] == [
        {'training_start': '0', 'training_end': '47', 'test_start': '48', 'test_end': '59', 'test_observations': 12},
        {'training_start': '0', 'training_end': '59', 'test_start': '60', 'test_end': '71', 'test_observations': 12},
        {'training_start': '0', 'training_end': '71', 'test_start': '72', 'test_end': '83', 'test_observations': 12}]


def test_horizons_are_validated_at_the_deployed_length_and_no_future_leakage():
    values = [10] * 60
    periods = list(map(str, range(60)))
    assert validate_forecast_model(values, periods, 'monthly', 2) is None
    first = validate_forecast_model(values, periods, 'monthly', 1, key='moving_average')
    changed = validate_forecast_model(values[:-12] + [100] * 12, periods, 'monthly', 1, key='moving_average')
    assert first['validation']['calibration_metrics'] == changed['validation']['calibration_metrics']
    assert first['validation']['metrics']['mae'] == 0
    assert changed['validation']['metrics']['mae'] == 90
    assert changed['forecast_fit']['point'] == [100] * 12


def test_all_categories_and_horizons_use_configured_ets():
    values = [6] * 120 + list(range(1, 13))
    history = history_series(values)
    for row in history['monthly']:
        row['causes']['example condition'] = min(2, row['total'])
    with patch.object(cause_forecasting_engine, 'fit_candidate', wraps=fit_candidate) as fit, \
         patch('api.offices.mayor.cause_forecast_backtest.fit_candidate', wraps=fit_candidate) as validation_fit:
        for horizon in (1, 2, 3):
            for cause in ('', 'example condition'):
                result = analyze_series(history, cause, horizon)
                assert result['model']['key'] == 'ets_aadn'
                assert result['model']['configuration'] == 'ETS(A,Ad,N)'
                assert [row['key'] for row in result['model_readiness']] == ['ets_aadn']
                assert [row['key'] for row in result['model']['validation']['models']] == ['ets_aadn']
                assert len(result['forecast']) == 12 * horizon
                assert all(math.isfinite(row['value']) and row['value'] >= 0 for row in result['forecast'])
    calls = fit.call_args_list + validation_fit.call_args_list
    assert len(calls) == 24
    assert {call.args[2] for call in calls} == {'ets_aadn'}


def test_each_real_model_fits_synthetic_monthly_counts_and_returns_ordered_intervals():
    values = [max(1, round(24 + .18 * index + 4 * math.sin(2 * math.pi * index / 12)
        + (index % 5) - 2)) for index in range(120)]
    for key in REAL_MODELS:
        if key == 'ensemble_top3':
            continue
        minimum = MODEL_CONFIG[key]['monthly']
        assert minimum is not None
        fitted = fit_predict(values[:100], 12, key, 'monthly', '2018-01', intervals=True)
        assert len(fitted['point']) == 12
        assert interval_bounds_are_ordered(fitted['point'], fitted['lower_80'], fitted['upper_80'])
        assert interval_bounds_are_ordered(fitted['point'], fitted['lower_95'], fitted['upper_95'])
        assert all(low95 <= low80 <= value <= high80 <= high95 for low95, low80, value, high80, high95 in zip(
            fitted['lower_95'], fitted['lower_80'], fitted['point'], fitted['upper_80'], fitted['upper_95']))


def test_synthetic_demo_history_has_seasonal_trend_and_clear_provenance():
    payload = synthetic_demo_fixture(date(2026, 11, 21), months=120, seed=17)
    history = payload['history']
    assert payload['provenance']['is_synthetic'] is True
    assert payload['provenance']['source'] == 'generated_demo_fixture'
    assert len(history['monthly']) == 122
    assert sum(not row['partial'] for row in history['monthly']) == 120
    totals = [row['total'] for row in history['monthly']]
    assert len(set(totals)) > 12
    assert history['quality']['synthetic_demo_records'] > 0
    assert all(row['key'].startswith('synthetic ') for row in history['causes'])


def test_synthetic_forecast_mode_never_reads_database(client):
    with patch('api.offices.mayor.cause_forecasting.historical_rows', side_effect=AssertionError('Database read')):
        response = client.get(PREFIX + 'forecast/', {'demo': 'true', 'horizon': 1})
    assert response.status_code == 200
    assert response.data['status'] == 'ok'
    assert response.data['provenance']['is_synthetic'] is True
    assert response.data['is_synthetic'] is True
    assert response.data['history']['quality']['synthetic_demo_records'] > 0
    assert response.data['model']['key'] == 'ets_aadn'
    assert response.data['forecast']
    assert 'Private fixture' not in str(response.data)


def test_management_command_writes_a_synthetic_fixture_without_database_queries(db, tmp_path):
    path = tmp_path / 'forecast-demo.json'
    with CaptureQueriesContext(connection) as queries:
        call_command('generate_forecast_demo', output=path, months=96, seed=19,
            as_of='2026-11-21', verbosity=0)
    payload = json.loads(path.read_text(encoding='utf-8'))
    assert not queries
    assert payload['provenance']['is_synthetic'] is True
    assert len(payload['history']['monthly']) == 98
    assert sum(not row['partial'] for row in payload['history']['monthly']) == 96


@pytest.mark.parametrize('horizon,observations', [(1, 60), (2, 96), (3, 132)])
def test_monthly_forecast_values_periods_and_validated_horizons(horizon, observations):
    data = history_series([10] * observations)
    result = analyze_series(data, '', horizon)
    assert result['status'] == 'ok'
    assert len(result['forecast']) == 12 * horizon
    assert result['forecast'][0]['value'] == 10
    assert result['summary']['forecasted_recorded_applications'] == 120 * horizon
    assert result['summary']['forecasted_recorded_deaths'] == result['summary']['forecasted_recorded_applications']
    assert result['summary']['change_percentage'] == 0
    assert result['training']['observations'] == observations
    assert result['prediction_intervals']['available'] is True
    for item in result['forecast']:
        assert 0 <= item['lower_95'] <= item['lower_80'] <= item['value']
        assert item['value'] <= item['upper_80'] <= item['upper_95']
        assert item['lower'] == item['lower_80'] and item['upper'] == item['upper_80']


def test_annual_fallback_and_unsupported_horizon():
    history = history_series([2, 2, 2, 2, 2, 3, 6, 9], 'annual')
    result = analyze_series(history, '', 1, model_key='moving_average')
    assert result['frequency'] == 'annual'
    assert result['supported_horizons'] == [1]
    assert result['model']['key'] == 'moving_average'
    assert result['model']['diagnostics']['window_observations'] == 3
    assert result['forecast'][0]['period'] == '2008'
    assert result['forecast'][0]['value'] == 6
    assert result['summary']['latest_year_actual'] == 9
    assert analyze_series(history, '', 2, model_key='moving_average')['status'] == 'unsupported_horizon'


def test_category_sufficiency():
    data = history_series([3] * 60)
    assert analyze_series(data, 'example condition', 1)['status'] == 'ok'
    assert analyze_series(data, 'different condition', 1)['status'] == 'insufficient_data'


def test_cause_ranking_uses_matching_calendar_periods_and_unrounded_expectations():
    def series(value, period='2027-01', frequency='monthly'):
        return {'status': 'ok', 'forecast': [{'period': period, 'value': value}], 'frequency': frequency}
    categories = {'a': series(10.01), 'b': series(10.49), 'annual': series(100, '2027', 'annual'),
        'other period': series(100, '2027-02')}
    assert leading_forecast_cause(categories, series(20))['label'] == 'B'
    assert leading_forecast_cause(categories, {'status': 'insufficient_data'}) is None


@pytest.fixture
def client(db, monkeypatch):
    cache.clear()
    monkeypatch.setattr('api.offices.mayor.cause_forecasting.timezone.localdate', lambda: TODAY)
    mayor = get_user_model().objects.create_user('forecast-mayor')
    UserProfile.objects.create(user=mayor, role='mayor')
    client = APIClient()
    client.force_authenticate(mayor)
    return client


def save_row(index, death, cause='Example condition'):
    application = BurialApplication.objects.create(application_id=f'FORECAST-{index}',
        deceased_name=f'Private fixture {index}', applicant_name='Private applicant', deceased_date_of_death=death)
    document = BurialDocument(application=application, document_type='death_certificate', document_file='fixture.pdf')
    BurialDocument.objects.bulk_create([document])
    DeathCertificateReview.objects.create(document=document, document_version=document.file_version,
        cause_of_death=cause, verified_at=STAMP)
    return application, document


@pytest.mark.parametrize('suffix', ['forecast', 'history', 'model-info'])
def test_api_empty_dataset_is_explicit_and_private(client, suffix):
    response = client.get(PREFIX + suffix + '/')
    assert response.status_code == 200
    assert 'private' in response['Cache-Control'] and 'no-store' in response['Cache-Control']
    if suffix != 'history':
        assert response.data['status'] == 'insufficient_data'
        assert response.data['model'] is None


@pytest.mark.parametrize('params', [{'horizon': 0}, {'horizon': 4}, {'horizon': 'x'}, {'horizon': 1.5}, {'cause': 'x' * 2001}])
def test_api_rejects_invalid_queries(client, params):
    assert client.get(PREFIX + 'forecast/', params).status_code == 400


@pytest.mark.parametrize('role', ['user', 'staff', 'planning', None, 'limited-mayor'])
@pytest.mark.parametrize('suffix', ['forecast', 'history', 'model-info'])
def test_api_permissions(client, role, suffix):
    user = None
    if role:
        user = get_user_model().objects.create_user('forecast-' + role)
        UserProfile.objects.create(user=user, role='mayor' if role == 'limited-mayor' else role,
            permissions=['manage_users'] if role == 'limited-mayor' else ['generate_reports'])
    client.force_authenticate(user)
    assert client.get(PREFIX + suffix + '/').status_code in (401, 403)


def test_real_orm_forecast_is_read_only_cached_and_invalidated_by_deletion(client):
    # Jan 2021 is conservatively omitted; Feb 2021-Oct 2026 gives 69 full bins.
    for index in range(70):
        save_row(index, month_add(date(2021, 1, 1), index))
    before = list(DeathCertificateReview.objects.values())
    with CaptureQueriesContext(connection) as queries:
        result = forecast_report('', 1)
    assert len(queries) == 1
    assert result['status'] == 'ok'
    assert result['summary']['forecasted_recorded_applications'] == 12
    assert result['leading_cause']['label'] == 'EXAMPLE CONDITION'
    assert 'Private fixture' not in str(result) and 'FORECAST-' not in str(result)
    with patch.object(cause_forecasting_engine, 'validate_forecast_model', side_effect=AssertionError('Unexpected refit')):
        assert forecast_report('', 1)['generated_at'] == result['generated_at']
    assert list(DeathCertificateReview.objects.values()) == before
    BurialApplication.objects.all().delete()
    assert forecast_report('', 1)['status'] == 'insufficient_data'


def test_certificate_replacement_invalidation_and_no_burial_date_substitution(client):
    app, doc = save_row(1, date(2024, 2, 1))
    BurialApplication.objects.filter(pk=app.pk).update(burial_date=date(2025, 5, 1))
    result = client.get(PREFIX + 'forecast/').data
    assert result['history']['monthly'][0]['period'] == '2024-02'
    assert result['history']['causes'][0]['count'] == 1
    BurialDocument.objects.filter(pk=doc.pk).update(file_version=uuid.uuid4())
    assert client.get(PREFIX + 'forecast/').data['history']['causes'] == []


def test_missing_review_schema_returns_actionable_error(client):
    from django.db.utils import ProgrammingError
    with patch('api.offices.mayor.cause_forecasting.forecast_report', side_effect=ProgrammingError('missing table')), \
         patch.object(connection.introspection, 'table_names', return_value=[]):
        response = client.get(PREFIX + 'forecast/')
    assert response.status_code == 503
    assert response.data['status'] == 'schema_unavailable'
    assert 'migrations' in response.data['detail']
