"""Request-time candidate forecasters for recorded application counts.

The dashboard engine uses the configured model, currently ETS(A,Ad,N). Other
implementations are available for offline comparisons. Fits use the supplied chronological training prefix.
No fitted result is persisted.
"""
from __future__ import annotations

import math
import random
import warnings

BASELINE_MODELS = {
    'naive': 'Naive (last observed count)',
    'mean': 'Historical mean',
    'moving_average': 'Moving average',
    'ses_02': 'Simple exponential smoothing (alpha 0.2)',
    'ses_05': 'Simple exponential smoothing (alpha 0.5)',
    'ses_08': 'Simple exponential smoothing (alpha 0.8)',
    'seasonal_naive': 'Seasonal naive (12 months)',
    'drift': 'Naive with drift',
}

REAL_MODELS = {
    'ets_additive': 'ETS additive trend',
    'ets_damped': 'ETS damped additive trend',
    'ets_seasonal': 'ETS additive trend and seasonality',
    'ets_damped_seasonal': 'ETS damped trend and seasonality',
    'sarima_auto': 'SARIMA (small AIC order search)',
    'count_glm': 'Poisson / Negative Binomial GLM',
    'random_forest_lags': 'Random forest with lag features',
    'ensemble_top3': 'Top-three model ensemble',
}

MODEL_FAMILIES = {
    **{key: 'benchmark' for key in BASELINE_MODELS},
    'ets_additive': 'statistical',
    'ets_damped': 'statistical',
    'ets_seasonal': 'statistical',
    'ets_damped_seasonal': 'statistical',
    'sarima_auto': 'statistical',
    'count_glm': 'statistical',
    'random_forest_lags': 'machine_learning',
    'ensemble_top3': 'ensemble',
}

MOVING_AVERAGE_WINDOWS = {'monthly': 12, 'annual': 3}

# Minimum training-prefix observations. The validation layer also requires
# three horizon-length blocks after this prefix: two selection blocks and one
# untouched final test block. None means this frequency is unsupported.
MODEL_CONFIG = {
    'naive': {'monthly': 24, 'annual': 5},
    'mean': {'monthly': 24, 'annual': 5},
    'moving_average': {'monthly': 24, 'annual': 5},
    'ses_02': {'monthly': 24, 'annual': 5},
    'ses_05': {'monthly': 24, 'annual': 5},
    'ses_08': {'monthly': 24, 'annual': 5},
    'seasonal_naive': {'monthly': 24, 'annual': None},
    'drift': {'monthly': 24, 'annual': 5},
    'ets_additive': {'monthly': 36, 'annual': 10},
    'ets_damped': {'monthly': 48, 'annual': 12},
    'ets_seasonal': {'monthly': 60, 'annual': None},
    'ets_damped_seasonal': {'monthly': 72, 'annual': None},
    'sarima_auto': {'monthly': 72, 'annual': None},
    'count_glm': {'monthly': 36, 'annual': 12},
    'random_forest_lags': {'monthly': 60, 'annual': None},
}

SARIMA_GRID = (
    ((0, 0, 0), (0, 0, 0, 12)),
    ((1, 0, 0), (0, 0, 0, 12)),
    ((0, 0, 1), (0, 0, 0, 12)),
    ((1, 1, 0), (0, 0, 0, 12)),
    ((0, 0, 1), (1, 0, 0, 12)),
)


def model_name(key):
    return BASELINE_MODELS.get(key) or REAL_MODELS.get(key) or key.replace('_', ' ').title()


def minimum_training(key, frequency):
    return MODEL_CONFIG.get(key, {}).get(frequency)


def predict_baseline(values, steps, method, frequency):
    """Return nonnegative benchmark estimates using historical counts only."""
    values = [float(value) for value in values]
    if not values or steps < 1:
        return []
    if method == 'seasonal_naive':
        if len(values) < 12:
            raise ValueError('Seasonal naive requires at least 12 monthly observations.')
        result = [values[-12 + index % 12] for index in range(steps)]
    elif method == 'drift':
        if len(values) < 2:
            raise ValueError('Drift requires at least two training observations.')
        slope = (values[-1] - values[0]) / (len(values) - 1)
        result = [values[-1] + slope * (index + 1) for index in range(steps)]
    else:
        level = values[-1]
        if method == 'mean':
            level = sum(values) / len(values)
        elif method == 'moving_average':
            recent = values[-MOVING_AVERAGE_WINDOWS[frequency]:]
            level = sum(recent) / len(recent)
        elif method.startswith('ses_'):
            alpha = {'ses_02': .2, 'ses_05': .5, 'ses_08': .8}[method]
            level = values[0]
            for value in values[1:]:
                level = alpha * value + (1 - alpha) * level
        elif method != 'naive':
            raise ValueError(f'Unknown benchmark model: {method}.')
        result = [level] * steps
    return [max(0.0, float(value)) for value in result]


def _linear_quantile(values, probability):
    values = sorted(float(value) for value in values if math.isfinite(float(value)))
    if not values:
        return 0.0
    position = (len(values) - 1) * probability
    low = math.floor(position)
    high = math.ceil(position)
    if low == high:
        return values[low]
    return values[low] + (values[high] - values[low]) * (position - low)


def _interval_payload(points, samples, method):
    lower_80, upper_80, lower_95, upper_95 = [], [], [], []
    for index, point in enumerate(points):
        distribution = [max(0.0, float(value)) for value in samples[index]]
        lower_80.append(max(0.0, min(float(point), _linear_quantile(distribution, .10))))
        upper_80.append(max(float(point), _linear_quantile(distribution, .90)))
        lower_95.append(max(0.0, min(float(point), _linear_quantile(distribution, .025))))
        upper_95.append(max(float(point), _linear_quantile(distribution, .975)))
    return {
        'lower_80': lower_80, 'upper_80': upper_80,
        'lower_95': lower_95, 'upper_95': upper_95,
        'method': method,
    }


def _residual_bootstrap(points, residuals, seed=41823):
    """Approximate future-count intervals by resampling training residuals."""
    import numpy as np

    residuals = [float(value) for value in residuals if math.isfinite(float(value))]
    if len(residuals) < 2:
        residuals = [0.0]
    rng = np.random.default_rng(seed)
    residual_array = np.asarray(residuals, dtype=float)
    samples = []
    simulations = 800
    for lead, point in enumerate(points, start=1):
        errors = rng.choice(residual_array, size=simulations, replace=True)
        samples.append(np.maximum(0.0, float(point) + errors * math.sqrt(lead)))
    return _interval_payload(points, samples, 'Residual bootstrap approximation')


def _baseline_residuals(values, method, frequency):
    warmup = 12 if method == 'seasonal_naive' else 2
    residuals = []
    for index in range(warmup, len(values)):
        try:
            estimate = predict_baseline(values[:index], 1, method, frequency)[0]
        except (ValueError, ZeroDivisionError):
            continue
        residuals.append(float(values[index]) - estimate)
    return residuals


def _starting_month(period_start):
    try:
        return int(str(period_start).split('-')[1])
    except (IndexError, ValueError, TypeError):
        return 1


def _design_matrix(start, length, frequency, month_start):
    import numpy as np

    index = np.arange(start, start + length, dtype=float)
    # A fixed scale keeps training and future trend terms on the same basis.
    trend = index / 100.0
    columns = [np.ones(length, dtype=float), trend]
    if frequency == 'monthly':
        months = (month_start - 1 + index.astype(int)) % 12
        # January is the reference level; the remaining month indicators model
        # calendar seasonality without adding an unidentified intercept.
        columns.extend((months == month).astype(float) for month in range(1, 12))
    return np.column_stack(columns)


def _count_glm(values, steps, frequency, month_start, intervals):
    import numpy as np
    import statsmodels.api as sm

    y = np.asarray(values, dtype=float)
    x = _design_matrix(0, len(y), frequency, month_start)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        poisson_fit = sm.GLM(y, x, family=sm.families.Poisson()).fit(maxiter=100)
    dispersion = float(poisson_fit.pearson_chi2 / max(1, poisson_fit.df_resid))
    mean = float(np.mean(y))
    variance = float(np.var(y, ddof=1)) if len(y) > 1 else mean
    alpha = max(0.0, (variance - mean) / max(mean * mean, 1e-9))
    use_negative_binomial = dispersion > 1.25 and alpha > 1e-6
    fit = poisson_fit
    family = 'Poisson'
    nb_fallback = ''
    if use_negative_binomial:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                fit = sm.GLM(y, x, family=sm.families.NegativeBinomial(alpha=alpha)).fit(maxiter=100)
            family = 'Negative Binomial'
        except Exception as error:  # A usable Poisson candidate remains available.
            nb_fallback = f'Negative Binomial fit failed ({type(error).__name__}); Poisson was retained.'
    future_x = _design_matrix(len(y), steps, frequency, month_start)
    point = np.maximum(0.0, np.asarray(fit.predict(future_x), dtype=float))
    result = {'point': point.tolist(), 'diagnostics': {
        'family': family, 'poisson_dispersion': dispersion,
        'negative_binomial_alpha': alpha if family == 'Negative Binomial' else None,
        'family_note': nb_fallback,
    }}
    if intervals:
        from scipy.stats import nbinom, poisson

        if family == 'Negative Binomial':
            size = 1.0 / max(alpha, 1e-9)
            probability = size / (size + point)
            distribution = nbinom
            args = (size, probability)
        else:
            distribution = poisson
            args = (point,)
        for level, lower_q, upper_q in ((80, .10, .90), (95, .025, .975)):
            lower = np.asarray(distribution.ppf(lower_q, *args), dtype=float)
            upper = np.asarray(distribution.ppf(upper_q, *args), dtype=float)
            result[f'lower_{level}'] = np.maximum(0.0, np.minimum(point, lower)).tolist()
            result[f'upper_{level}'] = np.maximum(point, upper).tolist()
        result['interval_method'] = f'{family} conditional predictive count distribution'
    return result


def _ets(values, steps, key, frequency, period_start, intervals):
    import numpy as np
    import pandas as pd
    from statsmodels.tsa.holtwinters import ExponentialSmoothing

    seasonal = key in ('ets_seasonal', 'ets_damped_seasonal')
    damped = key in ('ets_damped', 'ets_damped_seasonal')
    trend = 'add'
    kwargs = {
        'trend': trend,
        'damped_trend': damped,
        'initialization_method': 'estimated',
    }
    if seasonal:
        kwargs.update(seasonal='add', seasonal_periods=12)
    if frequency == 'monthly':
        try:
            index = pd.period_range(start=period_start or '2000-01', periods=len(values), freq='M')
            series = pd.Series(np.asarray(values, dtype=float), index=index)
        except (TypeError, ValueError):
            series = pd.Series(np.asarray(values, dtype=float))
    else:
        series = pd.Series(np.asarray(values, dtype=float))
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        fit = ExponentialSmoothing(series, **kwargs).fit(optimized=True, use_brute=False)
    point = np.maximum(0.0, np.asarray(fit.forecast(steps), dtype=float))
    result = {'point': point.tolist(), 'diagnostics': {'family': 'ETS / Holt-Winters', 'aic': float(fit.aic)}}
    if intervals:
        residuals = np.asarray(fit.resid, dtype=float)
        result.update(_residual_bootstrap(point.tolist(), residuals.tolist(), seed=9017))
        result['interval_method'] = 'ETS one-step residual bootstrap approximation'
    return result


def _sarima(values, steps, period_start, intervals):
    import numpy as np
    from statsmodels.tsa.statespace.sarimax import SARIMAX

    best_fit, best_spec = None, None
    failures = 0
    y = np.asarray(values, dtype=float)
    for order, seasonal_order in SARIMA_GRID:
        trend = 'c' if order[1] == 0 and seasonal_order[1] == 0 else 'n'
        try:
            model = SARIMAX(
                y, order=order, seasonal_order=seasonal_order, trend=trend,
                enforce_stationarity=False, enforce_invertibility=False,
                simple_differencing=False,
            )
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                fitted = model.fit(disp=False, maxiter=60)
            if not math.isfinite(float(fitted.aic)):
                failures += 1
                continue
            if best_fit is None or float(fitted.aic) < float(best_fit.aic):
                best_fit, best_spec = fitted, (order, seasonal_order)
        except Exception:
            failures += 1
    if best_fit is None:
        raise RuntimeError('All small-grid SARIMA specifications failed to fit.')
    prediction = best_fit.get_forecast(steps=steps)
    point = np.maximum(0.0, np.asarray(prediction.predicted_mean, dtype=float))
    result = {'point': point.tolist(), 'diagnostics': {
        'family': 'SARIMA', 'order': list(best_spec[0]),
        'seasonal_order': list(best_spec[1]), 'aic': float(best_fit.aic),
        'aic_grid_failures': failures,
    }}
    if intervals:
        ci80 = np.asarray(prediction.conf_int(alpha=.20), dtype=float)
        ci95 = np.asarray(prediction.conf_int(alpha=.05), dtype=float)
        result.update({
            'lower_80': np.maximum(0.0, np.minimum(point, ci80[:, 0])).tolist(),
            'upper_80': np.maximum(point, ci80[:, 1]).tolist(),
            'lower_95': np.maximum(0.0, np.minimum(point, ci95[:, 0])).tolist(),
            'upper_95': np.maximum(point, ci95[:, 1]).tolist(),
            'interval_method': 'SARIMA forecast prediction intervals',
        })
    return result


def _lag_features(history, position, month_start):
    import numpy as np

    recent = np.asarray(history[-12:], dtype=float)
    month = (month_start - 1 + position) % 12
    return np.asarray([
        history[-1], history[-2], history[-3], history[-12],
        float(np.mean(recent[-3:])), float(np.mean(recent)),
        *[1.0 if month == value else 0.0 for value in range(12)],
    ], dtype=float)


def _forest(values, steps, month_start, intervals):
    import numpy as np
    from sklearn.ensemble import RandomForestRegressor

    y = np.asarray(values, dtype=float)
    def fit_forest(matrix, target):
        estimator = RandomForestRegressor(
            n_estimators=160, max_depth=5, min_samples_leaf=2,
            bootstrap=True, random_state=20261129, n_jobs=1,
        )
        estimator.fit(matrix, target)
        return estimator

    split = max(36, int(len(y) * .80))
    split = min(split, len(y) - 8)
    calibration_residuals = []
    if intervals and split > 12:
        train_rows = list(range(12, split))
        calibration_matrix = np.vstack([_lag_features(y[:index], index, month_start) for index in train_rows])
        calibration_target = y[train_rows]
        calibration_forest = fit_forest(calibration_matrix, calibration_target)
        for index in range(split, len(y)):
            feature = _lag_features(y[:index], index, month_start).reshape(1, -1)
            calibration_residuals.append(float(y[index] - calibration_forest.predict(feature)[0]))

    rows = list(range(12, len(y)))
    matrix = np.vstack([_lag_features(y[:index], index, month_start) for index in rows])
    target = y[rows]
    fit = fit_forest(matrix, target)
    history = y.astype(float).tolist()
    point = []
    for offset in range(steps):
        feature = _lag_features(history, len(y) + offset, month_start).reshape(1, -1)
        estimate = max(0.0, float(fit.predict(feature)[0]))
        point.append(estimate)
        history.append(estimate)
    result = {'point': point, 'diagnostics': {
        'family': 'Random forest regression', 'features': [
            'lag_1', 'lag_2', 'lag_3', 'lag_12', 'rolling_mean_3', 'rolling_mean_12', 'month_of_year_one_hot'],
        'trees': len(fit.estimators_), 'calibration_observations': len(calibration_residuals),
    }}
    if intervals:
        if len(calibration_residuals) < 2:
            calibration_residuals = [float(y[index] - fit.predict(matrix[row:row + 1])[0])
                for row, index in enumerate(rows)]
        result.update(_residual_bootstrap(point, calibration_residuals, seed=77191))
        result['interval_method'] = 'Walk-forward calibration residual bootstrap approximation'
    return result


def fit_predict(values, steps, key, frequency, period_start=None, *, intervals=False,
                ensemble_members=None, interval_residuals=None):
    """Fit one candidate to the supplied training prefix and return point values."""
    values = [float(value) for value in values]
    month_start = _starting_month(period_start)
    if key in BASELINE_MODELS:
        point = predict_baseline(values, steps, key, frequency)
        result = {'point': point, 'diagnostics': {'family': 'benchmark'}}
        if intervals:
            residuals = interval_residuals or _baseline_residuals(values, key, frequency)
            result.update(_residual_bootstrap(point, residuals, seed=19331))
        return result
    if key == 'ensemble_top3':
        members = ensemble_members or []
        forecasts = [fit_predict(values, steps, member, frequency, period_start)['point'] for member in members]
        if not forecasts:
            raise ValueError('The ensemble has no validated members.')
        point = [max(0.0, sum(forecast[index] for forecast in forecasts) / len(forecasts))
            for index in range(steps)]
        result = {'point': point, 'diagnostics': {'family': 'top-three ensemble', 'members': members}}
        if intervals:
            result.update(_residual_bootstrap(point, interval_residuals or [], seed=55331))
        return result
    if key.startswith('ets_'):
        return _ets(values, steps, key, frequency, period_start, intervals)
    if key == 'sarima_auto':
        return _sarima(values, steps, period_start, intervals)
    if key == 'count_glm':
        return _count_glm(values, steps, frequency, month_start, intervals)
    if key == 'random_forest_lags':
        if frequency != 'monthly':
            raise ValueError('Random forest lags require monthly observations and month-of-year features.')
        return _forest(values, steps, month_start, intervals)
    raise ValueError(f'Unknown forecast model: {key}.')


def interval_bounds_are_ordered(point, lower, upper):
    return all(0 <= low <= value <= high
        for value, low, high in zip(point, lower, upper))
