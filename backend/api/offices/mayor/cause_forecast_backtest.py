"""Forecast-length historical tests and interval calibration."""
import math

import numpy as np

from .cause_forecast_ets import (
    ETS_CONFIGS, SIMULATIONS, ForecastUnavailable, fit_ets, summarize_paths, validate_counts,
)
from .cause_forecast_models import _baseline_residuals, minimum_training, predict_baseline


COMPARISON_MODELS = ('moving_average', 'naive', 'seasonal_naive', *ETS_CONFIGS)


def minimum_observations(key, frequency):
    if key in ETS_CONFIGS:
        spec = ETS_CONFIGS[key]
        return spec.monthly_min if frequency == 'monthly' else spec.annual_min
    return minimum_training(key, frequency)


def naive_scale(values):
    return float(np.mean(np.abs(np.diff(values)))) if len(values) > 1 else None


def error_metrics(actual, forecasts, mase_scale=None):
    observed, predicted = np.asarray(actual, dtype=float), np.asarray(forecasts, dtype=float)
    if observed.shape != predicted.shape:
        raise ValueError('Actual and forecast vectors must have the same shape.')
    if not observed.size:
        return dict.fromkeys(('mae', 'rmse', 'wape_percentage', 'mase', 'bias', 'cumulative_error'))
    errors = predicted - observed
    mae = float(np.mean(np.abs(errors)))
    return {
        'mae': mae,
        'rmse': float(np.sqrt(np.mean(errors ** 2))),
        'wape_percentage': float(np.sum(np.abs(errors)) / observed.sum() * 100) if observed.sum() else None,
        'mase': mae / mase_scale if mase_scale is not None and mase_scale > 0 else None,
        'bias': float(errors.mean()),
        'cumulative_error': float(errors.sum()),
    }


def fit_candidate(values, steps, key, frequency, *, with_paths=True):
    minimum = minimum_observations(key, frequency)
    if minimum is None or len(values) < minimum:
        raise ForecastUnavailable('Insufficient complete training history for this configuration.')
    if key in ETS_CONFIGS:
        return fit_ets(values, steps, key, frequency, with_paths=with_paths)
    counts = validate_counts(values)
    points = np.asarray(predict_baseline(counts, steps, key, frequency), dtype=float)
    paths = None
    if with_paths:
        # An approximate joint benchmark distribution with centered empirical
        # innovations. Shared early innovations give paths dependence over lead time.
        errors = np.asarray(_baseline_residuals(counts.tolist(), key, frequency), dtype=float)
        errors = errors - errors.mean() if len(errors) else np.zeros(1)
        innovations = np.random.default_rng(20261129).choice(errors, (steps, SIMULATIONS))
        paths = np.maximum(points[:, None] + innovations.cumsum(axis=0), 0)
    return points, paths, {}


def phase_origins(observations, steps, phase_width=None):
    """Targets end within disjoint selection, calibration and final blocks."""
    width = phase_width or steps
    if not 0 < steps <= width or observations <= 3 * width:
        raise ForecastUnavailable('Not enough history for separate validation periods.')
    return {phase: observations - remaining * width - steps
        for phase, remaining in (('selection', 2), ('calibration', 1), ('final', 0))}


def _calibration_multiplier(actual, points, paths, level):
    """Estimate one interval's path inflation from calibration errors only."""
    n = len(actual)
    if n < 12:
        return 1.0, 'fewer than 12 calibration observations'
    bounds = summarize_paths(points, paths)
    observed = np.asarray(actual, dtype=float)
    lower = np.asarray(bounds[f'lower_{level}'], dtype=float)
    upper = np.asarray(bounds[f'upper_{level}'], dtype=float)
    error = np.maximum(lower - observed, observed - upper)
    half_width = np.where(observed < lower, points - lower,
        np.where(observed > upper, upper - points, 1.0))
    scores = np.zeros(n)
    active = error > 0
    scores[active] = np.divide(error[active], half_width[active],
        out=np.full(np.count_nonzero(active), np.inf), where=half_width[active] > 0)
    rank = math.ceil((level / 100) * (n + 1))
    if rank > n:
        return 1.0, f'{level}% finite-sample calibration needs more than {n} observations'
    score = sorted(scores)[rank - 1]
    if not np.isfinite(score):
        return 1.0, f'{level}% calibration does not support a finite adjustment'
    return max(1.0, float(score)), ''


def interval_multipliers(actual, points, paths):
    """Calibrate 80% and 95% joint path bands independently on the middle block."""
    fitted, notes = {}, []
    for level in (80, 95):
        fitted[str(level)], note = _calibration_multiplier(actual, points, paths, level)
        if note:
            notes.append(note)
    note = ('Path inflation calibrated independently from the separate middle block.'
        if not notes else ' '.join(notes) + '. Unadjusted fitted bands are retained where finite calibration is unsupported.')
    return fitted, note


def forecast_intervals(points, paths, multipliers=1.0):
    """Build separate 80% and 95% bands from inflated joint forecast paths."""
    if isinstance(multipliers, dict):
        multiplier80, multiplier95 = float(multipliers['80']), float(multipliers['95'])
    else:
        multiplier80 = multiplier95 = float(multipliers)
    center = np.asarray(points, dtype=float)[:, None]
    paths = np.asarray(paths, dtype=float)
    adjusted80 = np.maximum(center + multiplier80 * (paths - center), 0)
    adjusted95 = np.maximum(center + multiplier95 * (paths - center), 0)
    if not np.isfinite(adjusted80).all() or not np.isfinite(adjusted95).all() \
            or not np.isfinite(adjusted80.cumsum(axis=0)).all() \
            or not np.isfinite(adjusted95.cumsum(axis=0)).all():
        raise ForecastUnavailable('Forecast intervals contain invalid simulated counts.')
    bands80, bands95 = summarize_paths(points, adjusted80), summarize_paths(points, adjusted95)
    return {
        'lower_80': bands80['lower_80'], 'upper_80': bands80['upper_80'],
        'lower_95': [min(low95, low80) for low95, low80 in zip(bands95['lower_95'], bands80['lower_80'])],
        'upper_95': [max(high95, high80) for high95, high80 in zip(bands95['upper_95'], bands80['upper_80'])],
        'cumulative': {
            'lower_80': bands80['cumulative']['lower_80'],
            'upper_80': bands80['cumulative']['upper_80'],
            'lower_95': [min(low95, low80) for low95, low80 in zip(
                bands95['cumulative']['lower_95'], bands80['cumulative']['lower_80'])],
            'upper_95': [max(high95, high80) for high95, high80 in zip(
                bands95['cumulative']['upper_95'], bands80['cumulative']['upper_80'])],
        },
    }


def coverage_metrics(actual, bounds):
    actual = np.asarray(actual)
    totals = actual.cumsum()
    result = {}
    for level in (80, 95):
        low, high = bounds[f'lower_{level}'], bounds[f'upper_{level}']
        covered = (actual >= low) & (actual <= high)
        cumulative = bounds['cumulative']
        total_low, total_high = cumulative[f'lower_{level}'][-1], cumulative[f'upper_{level}'][-1]
        result[f'coverage_{level}'] = float(covered.mean())
        result[f'covered_periods_{level}'] = int(covered.sum())
        result[f'mean_interval_width_{level}'] = float(np.mean(np.subtract(high, low)))
        result[f'cumulative_covered_{level}'] = bool(total_low <= totals[-1] <= total_high)
    return result


def evaluate_forecast(values, periods, frequency, steps, key, *, origins=None, training_at=None,
                      allow_partial=False):
    """Use selection for point comparison, calibration for intervals, and final for evaluation."""
    origins = origins or phase_origins(len(values), steps)
    evaluation = {}
    multipliers, calibration_note = {'80': 1.0, '95': 1.0}, ''
    for phase, origin in origins.items():
        training = training_at(origin) if training_at else values[:origin]
        actual = values[origin:origin + steps]
        if origin < 1 or len(actual) != steps:
            raise ForecastUnavailable('A historical evaluation block is incomplete.')
        metadata = {
            'phase': phase, 'training_end': periods[origin - 1], 'training_observations': len(training),
            'test_start': periods[origin], 'test_end': periods[origin + steps - 1],
            'test_observations': steps,
        }
        try:
            points, paths, _ = fit_candidate(training, steps, key, frequency)
            bands = forecast_intervals(points, paths, multipliers)
            evaluation[phase] = {'status': 'ok', **metadata,
                **error_metrics(actual, points, naive_scale(training)), **coverage_metrics(actual, bands)}
            if phase == 'calibration':
                multipliers, calibration_note = interval_multipliers(actual, points, paths)
        except ForecastUnavailable as error:
            if not allow_partial:
                raise
            evaluation[phase] = {'status': 'unavailable', 'reason': str(error), **metadata}
            if phase == 'calibration':
                calibration_note = 'Calibration unavailable. The final test uses the raw fitted distribution.'
    return evaluation, multipliers, calibration_note
