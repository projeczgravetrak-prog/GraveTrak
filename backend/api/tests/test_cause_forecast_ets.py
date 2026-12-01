"""Focused ETS and interval tests using isolated in-memory series."""
import math
from unittest.mock import patch

import numpy as np
import pytest

from api.offices.mayor.cause_forecast_backtest import (
    error_metrics, forecast_intervals, interval_multipliers, phase_origins,
)
from api.offices.mayor.cause_forecast_ets import (
    ETS_CONFIGS, ForecastUnavailable, SIMULATIONS, fit_ets, validate_counts,
)
from api.offices.mayor.cause_forecasting_engine import analyze_series


def monthly_values(length=132):
    return [max(0, round(22 + .11 * index + 3 * math.sin(index * 2 * math.pi / 12)
        + ((index * 7) % 5 - 2))) for index in range(length)]


def series_history(values, frequency='monthly'):
    bins = []
    for index, value in enumerate(values):
        if frequency == 'monthly':
            year, month = divmod(2015 * 12 + index, 12)
            period = f'{year:04d}-{month + 1:02d}'
        else:
            period = str(2000 + index)
        bins.append({'period': period, 'total': value,
            'causes': {'example cause': value}, 'partial': False})
    return {'monthly': bins if frequency == 'monthly' else [],
        'yearly': bins if frequency == 'annual' else []}


@pytest.mark.parametrize('key', list(ETS_CONFIGS))
def test_each_additive_ets_configuration_generates_nonnegative_joint_paths(key):
    values = monthly_values(84)
    point, paths, diagnostics = fit_ets(values, 12, key, 'monthly', with_paths=True)
    assert len(point) == 12
    assert paths.shape == (len(point), SIMULATIONS)
    assert np.isfinite(point).all() and (point >= 0).all()
    assert np.isfinite(paths).all() and (paths >= 0).all()
    assert diagnostics['constant_series'] is False


@pytest.mark.parametrize('horizon', [1, 2, 3])
@pytest.mark.parametrize('cause', ['', 'example cause'])
def test_monthly_forecast_supports_all_horizons_for_total_and_cause(horizon, cause):
    history = series_history(monthly_values())
    result = analyze_series(history, cause, horizon, model_key='ets_ann')
    assert result['status'] == 'ok'
    assert result['model']['key'] == 'ets_ann'
    assert result['model']['configuration'] == 'ETS(A,N,N)'
    assert len(result['forecast']) == horizon * 12
    assert result['prediction_intervals']['available']
    assert len(result['prediction_intervals']['cumulative_by_year']) == horizon


@pytest.mark.parametrize('horizon', [1, 2, 3])
def test_seasonal_ets_uses_explicit_nonseasonal_annual_fallback(horizon):
    values = [20 + ((index * 5) % 9) for index in range(17)]
    result = analyze_series(series_history(values, 'annual'), '', horizon, model_key='ets_aada')
    assert result['status'] == 'ok'
    assert result['frequency'] == 'annual'
    assert result['model']['key'] == 'ets_aadn'
    assert result['model']['configuration'] == 'ETS(A,Ad,N)'
    assert len(result['forecast']) == horizon


def test_constant_series_is_supported_without_invented_variability():
    point, paths, diagnostics = fit_ets([0] * 36, 24, 'ets_aada', 'monthly', with_paths=True)
    assert np.array_equal(point, np.zeros(24))
    assert np.array_equal(paths, np.zeros((24, SIMULATIONS)))
    assert diagnostics['constant_series'] is True


@pytest.mark.parametrize('values', [[1, None, 2], [1, float('nan'), 2], [1, -1, 2]])
def test_invalid_or_missing_count_observations_are_rejected(values):
    with pytest.raises(ForecastUnavailable):
        validate_counts(values)


def test_too_sparse_series_and_optimizer_failure_do_not_fall_back():
    with pytest.raises(ForecastUnavailable, match='Too few nonzero'):
        fit_ets([0] * 40 + [3], 12, 'ets_ann', 'monthly')
    history = series_history(monthly_values(60))
    with patch('api.offices.mayor.cause_forecasting_engine.evaluate_forecast',
               side_effect=ForecastUnavailable('ETS optimization failed')):
        result = analyze_series(history, '', 1, model_key='ets_ann')
    assert result['status'] == 'model_unavailable'
    assert result['forecast'] == []
    assert result['model'] is None


def test_independent_interval_calibration_preserves_nested_bands_and_joint_totals():
    points = np.full(24, 10.0)
    generator = np.random.default_rng(31)
    paths = np.maximum(points[:, None] + generator.normal(0, 2, (24, SIMULATIONS)), 0)
    actual = points + np.array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 5, -5, 7, -7])
    multipliers, note = interval_multipliers(actual, points, paths)
    bounds = forecast_intervals(points, paths, multipliers)
    assert set(multipliers) == {'80', '95'}
    assert 'independently' in note
    assert all(0 <= low95 <= low80 <= point <= high80 <= high95
        for low95, low80, point, high80, high95 in zip(
            bounds['lower_95'], bounds['lower_80'], points,
            bounds['upper_80'], bounds['upper_95']))
    assert all(low95 <= low80 <= high80 <= high95 for low95, low80, high80, high95 in zip(
        bounds['cumulative']['lower_95'], bounds['cumulative']['lower_80'],
        bounds['cumulative']['upper_80'], bounds['cumulative']['upper_95']))
    assert bounds['cumulative']['upper_80'][-1] < sum(bounds['upper_80'])


def test_short_calibration_reports_unavailable_95_percent_adjustment():
    points = np.full(12, 5.0)
    paths = np.tile(points[:, None], (1, SIMULATIONS))
    multipliers, note = interval_multipliers(np.full(12, 7.0), points, paths)
    assert multipliers == {'80': 1.0, '95': 1.0}
    assert '95% finite-sample calibration needs more than 12 observations' in note


def test_metrics_use_training_only_mase_scaling_and_origins_are_chronological():
    metrics = error_metrics([10, 12], [12, 12], mase_scale=2)
    assert metrics['mae'] == 1
    assert metrics['mase'] == .5
    origins = phase_origins(141, 36, 36)
    assert list(origins) == ['selection', 'calibration', 'final']
    assert [origins[name] for name in origins] == sorted(origins.values())
    assert origins['selection'] == 33 and origins['final'] == 105

