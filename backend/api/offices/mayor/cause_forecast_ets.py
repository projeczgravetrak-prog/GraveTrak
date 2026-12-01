"""Additive ETS fitting and joint prediction intervals for application counts."""
from dataclasses import dataclass
import warnings

import numpy as np
from statsmodels.tools.sm_exceptions import ConvergenceWarning
from statsmodels.tsa.exponential_smoothing.ets import ETSModel


class ForecastUnavailable(ValueError):
    """A forecast cannot be reported safely for this series and configuration."""


@dataclass(frozen=True)
class ETSConfig:
    label: str
    trend: bool
    damped: bool
    seasonal: bool = False
    monthly_min: int = 24
    annual_min: int | None = 5


ETS_CONFIGS = {
    'ets_ann': ETSConfig('ETS(A,N,N)', False, False),
    'ets_aan': ETSConfig('ETS(A,A,N)', True, False, annual_min=7),
    'ets_aadn': ETSConfig('ETS(A,Ad,N)', True, True, annual_min=7),
    'ets_aada': ETSConfig('ETS(A,Ad,A)', True, True, True, monthly_min=36, annual_min=None),
}
SIMULATIONS = 1200


def validate_counts(values):
    try:
        counts = np.asarray(values, dtype=float)
    except (TypeError, ValueError) as error:
        raise ForecastUnavailable('Observations must be valid nonnegative counts.') from error
    if counts.ndim != 1 or not np.isfinite(counts).all() or (counts < 0).any():
        raise ForecastUnavailable('Observations contain missing, invalid, or negative counts.')
    return counts


def _fit(counts, spec):
    # Retry with a different initialization of the same model if optimization fails.
    methods = ('estimated', 'heuristic') if len(counts) >= 10 else ('estimated',)
    for method in methods:
        try:
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter('always', ConvergenceWarning)
                warnings.simplefilter('ignore', RuntimeWarning)
                result = ETSModel(
                    counts, error='add', trend='add' if spec.trend else None,
                    damped_trend=spec.damped, seasonal='add' if spec.seasonal else None,
                    seasonal_periods=12 if spec.seasonal else None,
                    initialization_method=method, missing='raise',
                ).fit(disp=False, maxiter=1000)
            if any(issubclass(item.category, ConvergenceWarning) for item in caught):
                continue
            if not result.mle_retvals or not result.mle_retvals.get('converged'):
                continue
            params = dict(zip(result.model.param_names, map(float, result.params)))
            scale = float(result.scale)
            if not np.isfinite(list(params.values()) + [float(result.llf), scale]).all() or scale < 0:
                continue
            if any(not 0 <= value <= 1 for name, value in params.items()
                   if name.startswith('smoothing_') or name == 'damping_trend'):
                continue
            if spec.damped and not 0 < params.get('damping_trend', 0) < 1:
                continue
            return result, params, method
        except (ValueError, RuntimeError, FloatingPointError, OverflowError, np.linalg.LinAlgError):
            continue
    raise ForecastUnavailable('ETS optimization did not converge to valid parameters.')


def fit_ets(values, steps, key, frequency, *, with_paths=False, seed=20261129):
    spec = ETS_CONFIGS[key]
    counts = validate_counts(values)
    minimum = spec.monthly_min if frequency == 'monthly' else spec.annual_min
    if steps < 1 or minimum is None or len(counts) < minimum:
        raise ForecastUnavailable('The ETS configuration requires more complete history at this frequency.')
    if counts.max() == counts.min():
        # The zero-innovation, zero-trend limit of the requested additive model.
        points = np.repeat(counts[0], steps)
        paths = np.tile(points[:, None], (1, SIMULATIONS)) if with_paths else None
        return points, paths, {'constant_series': True, 'parameters': None,
            'estimated_innovation_variance': 0.0}
    if np.count_nonzero(counts) < (3 if frequency == 'annual' else 4):
        raise ForecastUnavailable('Too few nonzero observations for a stable ETS fit.')

    result, params, method = _fit(counts, spec)
    try:
        with np.errstate(over='raise', invalid='raise'):
            points = np.asarray(result.forecast(steps), dtype=float)
            paths = None
            if with_paths:
                # Supplying innovations explicitly works across statsmodels versions.
                innovations = np.random.default_rng(seed).normal(
                    0, np.sqrt(float(result.scale)), (steps, SIMULATIONS))
                paths = np.asarray(result.simulate(steps, anchor='end', repetitions=SIMULATIONS,
                    random_errors=innovations), dtype=float)
    except (ValueError, RuntimeError, FloatingPointError, OverflowError, np.linalg.LinAlgError) as error:
        raise ForecastUnavailable('ETS could not produce a valid forecast distribution.') from error
    if points.shape != (steps,) or not np.isfinite(points).all():
        raise ForecastUnavailable('ETS returned invalid point estimates.')
    if paths is not None and (paths.shape != (steps, SIMULATIONS) or not np.isfinite(paths).all()):
        raise ForecastUnavailable('ETS returned invalid simulated forecast paths.')
    return np.maximum(points, 0), np.maximum(paths, 0) if paths is not None else None, {
        'constant_series': False, 'parameters': params, 'initialization': method,
        'estimated_innovation_variance': float(result.scale),
    }


def summarize_paths(points, paths):
    """Estimate pointwise and cumulative bounds from the same simulated paths."""
    def bands(center, draws):
        low95, low80, high80, high95 = np.quantile(draws, [.025, .10, .90, .975], axis=1)
        return {
            'lower_80': np.minimum(center, low80).tolist(),
            'upper_80': np.maximum(center, high80).tolist(),
            'lower_95': np.minimum(center, low95).tolist(),
            'upper_95': np.maximum(center, high95).tolist(),
        }

    cumulative = bands(np.cumsum(points), np.cumsum(paths, axis=0))
    return {**bands(points, paths), 'cumulative': cumulative}
