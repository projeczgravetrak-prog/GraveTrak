"""Choose a supported frequency, validate the configured model, and format forecasts."""
import logging
import math
from datetime import date

from django.conf import settings

from .cause_forecast_backtest import (
    error_metrics, evaluate_forecast, fit_candidate, forecast_intervals, minimum_observations,
)
from .cause_forecast_ets import ETS_CONFIGS, ForecastUnavailable, validate_counts
from .cause_forecast_models import MOVING_AVERAGE_WINDOWS, model_name

logger = logging.getLogger(__name__)
FORECAST_MODEL = settings.GRAVETRAK_FORECAST_MODEL


def month_add(value, offset):
    year, month = divmod(value.year * 12 + value.month - 1 + offset, 12)
    return date(year, month + 1, 1)


def series_for(history, cause, frequency):
    bins = [row for row in history[frequency if frequency == 'monthly' else 'yearly'] if not row['partial']]
    return [row['causes'].get(cause, 0) if cause else row['total'] for row in bins], [row['period'] for row in bins]


def eligibility(values, frequency, cause):
    """Apply the established history and data-density safeguards."""
    positive = sum(value > 0 for value in values)
    if frequency == 'monthly':
        return (len(values) >= 60 and sum(values) >= 30
            and positive >= (12 if cause else math.ceil(.75 * len(values)))
            and sum(values[-12:]) > 0)
    return len(values) >= 8 and sum(values) >= 16 and positive >= 6 and sum(values[-2:]) > 0


def horizon_steps(horizon, frequency):
    return horizon * (12 if frequency == 'monthly' else 1)


def effective_model(key, frequency):
    return 'ets_aadn' if key == 'ets_aada' and frequency == 'annual' else key


def model_readiness(values, frequency, horizon, key=FORECAST_MODEL, cause=''):
    minimum = minimum_observations(key, frequency)
    required = minimum + 3 * horizon_steps(horizon, frequency)
    eligible = len(values) >= required and eligibility(values, frequency, cause)
    return [{'key': key, 'name': ETS_CONFIGS[key].label if key in ETS_CONFIGS else model_name(key),
        'family': 'statistical' if key in ETS_CONFIGS else 'benchmark',
        'status': 'eligible' if eligible else 'skipped',
        'minimum_training_observations': minimum, 'required_observations': required,
        'available_observations': len(values),
        'reason': '' if eligible else f'Requires {required} complete observations and sufficient recorded activity.'}]


def available_horizons(values, frequency, cause, key=FORECAST_MODEL):
    if not eligibility(values, frequency, cause):
        return []
    minimum = minimum_observations(key, frequency)
    if minimum is None:
        return []
    return [horizon for horizon in (1, 2, 3) if len(values) >= minimum + 3 * horizon_steps(horizon, frequency)]


def validate_forecast_model(values, periods, frequency, horizon, key=FORECAST_MODEL):
    steps = horizon_steps(horizon, frequency)
    minimum = minimum_observations(key, frequency)
    if minimum is None or len(values) < minimum + 3 * steps:
        return None

    evaluation, multiplier, calibration_note = evaluate_forecast(values, periods, frequency, steps, key)
    points, paths, diagnostics = fit_candidate(values, steps, key, frequency)
    bounds = forecast_intervals(points, paths, multiplier)
    spec = ETS_CONFIGS.get(key)
    if spec:
        name = spec.label
        description = 'Exponential smoothing gives recent observations more weight.'
        if spec.trend:
            description += (' Trend effects gradually diminish over the forecast.'
                if spec.damped else ' The fitted trend continues across the forecast.')
        if spec.seasonal:
            description += ' The model estimates a repeating 12-month pattern.'
        interval_method = 'Joint simulations from the fitted additive ETS state space model'
        family = 'statistical'
    else:
        name = model_name(key)
        window = MOVING_AVERAGE_WINDOWS[frequency]
        period_unit = 'months' if frequency == 'monthly' else 'years'
        description = f'Uses the average of the latest {window} complete {period_unit} for each forecast period.'
        diagnostics['window_observations'] = window
        interval_method = 'Joint residual bootstrap approximation'
        family = 'benchmark'

    final = evaluation['final']
    metrics = {field: final[field] for field in error_metrics([], [])}
    calibration = evaluation['calibration']
    return {
        'key': key, 'name': name, 'family': family, 'description': description,
        'configuration': spec.label if spec else None, 'diagnostics': diagnostics,
        'forecast_fit': {'point': points.tolist(), 'interval_method': interval_method, **bounds},
        'validation': {
            'method': 'Forecast-length historical blocks are ordered by time. '
                'The middle block calibrates intervals, and the latest block reports performance.',
            'folds': [{'training_start': periods[0], **{field: row[field] for field in (
                'training_end', 'test_start', 'test_end', 'test_observations')}} for row in evaluation.values()],
            'models': [{'key': key, 'name': name, 'family': family, 'status': 'validated',
                **{field: calibration[field] for field in metrics}}],
            'calibration_metrics': {field: calibration[field] for field in metrics},
            'calibration': {'multiplier': multiplier['80'], 'multiplier_95': multiplier['95'],
                'note': calibration_note, **calibration},
            'metrics': metrics, 'final_test': {'start': final['test_start'], 'end': final['test_end'],
                'observations': steps, 'selected_model': metrics, **final},
            'test_observations': steps, 'calibration_observations': steps,
            'caveat': 'These retrospective scores describe the currently saved history. '
                'Overlapping evidence and limited long-horizon tests constrain future accuracy claims.',
        },
    }


def _unavailable(status, readiness, model_info, supported, message, frequency=None):
    payload = {'status': status, 'supported_horizons': supported, 'forecast': [],
        'model': None, 'readiness': readiness, 'model_readiness': model_info, 'message': message}
    if frequency:
        payload['frequency'] = frequency
    return payload


def analyze_series(history, cause, horizon, *, model_key=FORECAST_MODEL):
    readiness, candidates, malformed = {}, {}, []
    for frequency in ('monthly', 'annual'):
        values, periods = series_for(history, cause, frequency)
        key = effective_model(model_key, frequency)
        try:
            validate_counts(values)
        except ForecastUnavailable:
            readiness[frequency] = {'observations': len(values), 'nonzero_periods': None, 'recorded_count': None}
            malformed.append(frequency)
            continue
        readiness[frequency] = {'observations': len(values),
            'nonzero_periods': sum(value > 0 for value in values), 'recorded_count': sum(values)}
        candidates[frequency] = (values, periods, key, available_horizons(values, frequency, cause, key))

    supported = sorted({h for _, _, _, horizons in candidates.values() for h in horizons})
    frequency = next((item for item, candidate in candidates.items() if horizon in candidate[3]), None)
    if not frequency:
        diagnostics = {name: model_readiness(values, name, horizon, key, cause)
            for name, (values, _, key, _) in candidates.items()}
        if supported:
            primary = next(name for name, candidate in candidates.items() if candidate[3])
            return _unavailable('unsupported_horizon', readiness, diagnostics[primary], supported,
                f'Available history cannot support a {horizon}-year forecast. Choose a supported period.', primary)
        if malformed:
            return _unavailable('model_unavailable', readiness, diagnostics, [],
                'The history contains missing or invalid observations. A forecast could not be calculated.')
        return _unavailable('insufficient_data', readiness, diagnostics, [],
            'Insufficient complete and active historical periods for the configured model and its validation blocks.')

    values, periods, key, _ = candidates[frequency]
    diagnostics = model_readiness(values, frequency, horizon, key, cause)
    try:
        model = validate_forecast_model(values, periods, frequency, horizon, key)
    except ForecastUnavailable as error:
        logger.info('Forecast unavailable for %s, %s, %s steps: %s',
            key, frequency, horizon_steps(horizon, frequency), error)
        return _unavailable('model_unavailable', readiness, diagnostics, supported,
            f'{diagnostics[0]["name"]} could not produce a reliable forecast. {error}', frequency)

    unit = horizon_steps(1, frequency)
    fitted = model['forecast_fit']
    expected = fitted['point']
    forecast = []
    for index, value in enumerate(expected):
        period = month_add(date.fromisoformat(periods[-1] + '-01'), index + 1).strftime('%Y-%m') if unit == 12 else str(int(periods[-1]) + index + 1)
        bounds = {field: round(fitted[field][index], 6) for field in ('lower_80', 'upper_80', 'lower_95', 'upper_95')}
        forecast.append({'period': period, 'value': round(value, 6),
            'display_count': math.floor(value + .5), 'lower': bounds['lower_80'], 'upper': bounds['upper_80'], **bounds})

    cumulative = []
    for year in range(1, horizon + 1):
        index = year * unit - 1
        cumulative.append({'years': year, 'end_period': forecast[index]['period'],
            'value': round(math.fsum(expected[:index + 1]), 6),
            **{field: round(bounds[index], 6) for field, bounds in fitted['cumulative'].items()}})
    latest_total = sum(values[-unit:])
    first_year = math.fsum(expected[:unit])
    change = (first_year - latest_total) / latest_total * 100 if latest_total else None
    forecasted_applications = math.floor(math.fsum(expected) + .5)
    return {'status': 'ok', 'supported_horizons': supported, 'frequency': frequency,
        'readiness': readiness, 'model_readiness': diagnostics,
        'message': 'The shaded bands estimate uncertainty around the forecast for each period.',
        'historical': [{'period': period, 'value': value} for period, value in zip(periods, values)],
        'forecast': forecast, 'model': {field: value for field, value in model.items() if field != 'forecast_fit'},
        'training': {'start': periods[0], 'end': periods[-1], 'observations': len(values)},
        'summary': {'forecasted_recorded_applications': forecasted_applications,
            'forecasted_recorded_deaths': forecasted_applications,
            'first_year_forecast': round(first_year, 2), 'latest_year_actual': latest_total,
            'change_percentage': round(change, 2) if change is not None else None,
            'comparison': 'First forecast year versus the latest 12 complete months or latest complete calendar year.'},
        'prediction_intervals': {'available': True, 'levels': [80, 95],
            'method': fitted['interval_method'], 'cumulative': cumulative[-1], 'cumulative_by_year': cumulative,
            'reason': 'Counts are bounded at zero. Intervals are estimates and may omit parameter uncertainty and changes in record coverage.'}}
