"""Retrospective comparison and timestamp-restricted sensitivity analysis."""
from collections import defaultdict
from datetime import date, datetime, time
from statistics import mean

from django.utils import timezone

from .cause_forecast_backtest import COMPARISON_MODELS, evaluate_forecast, minimum_observations, phase_origins
from .cause_forecast_ets import ETS_CONFIGS, ForecastUnavailable
from .cause_forecasting import aggregate_history
from .cause_forecasting_engine import available_horizons, horizon_steps, series_for

ACTIVATION_MARGIN = .05
METRICS = ('mase', 'mae', 'rmse', 'wape_percentage', 'bias', 'cumulative_error',
    'coverage_80', 'coverage_95', 'cumulative_covered_80', 'cumulative_covered_95',
    'mean_interval_width_80', 'mean_interval_width_95')


def vintage_builder(rows, logs):
    """Read current surviving records with availability and status as of each origin."""
    status_history = defaultdict(list)
    for log in logs:
        status_history[log['application_id']].append(log)

    def snapshot(period, frequency):
        period_date = date.fromisoformat(period + ('-01' if frequency == 'monthly' else '-01-01'))
        cutoff = timezone.make_aware(datetime.combine(period_date, time.min))
        surviving = []
        for row in rows:
            stamps = [row[field] for field in ('created_at', 'submitted_at') if row.get(field)]
            if not stamps or max(stamps) >= cutoff:
                continue
            changes = status_history[row['pk']]
            state = changes[0]['old_status'] if changes else row['status']
            for change in changes:
                if change['changed_at'] >= cutoff:
                    break
                state = change['new_status']
            known = dict(row, status=state)
            reviewed = known['certificate__cause_review__verified_at']
            if reviewed is not None and reviewed >= cutoff:
                known['certificate__cause_review__verified_at'] = None
            surviving.append(known)
        return aggregate_history(surviving, period_date)

    return snapshot


def _evaluate_row(values, periods, frequency, horizon, key, origins, training_at=None):
    if minimum_observations(key, frequency) is None:
        return {'status': 'not_applicable', 'reason': 'Configuration is unsupported for this frequency.'}
    try:
        phases, multiplier, note = evaluate_forecast(
            values, periods, frequency, horizon_steps(horizon, frequency), key,
            origins=origins, training_at=training_at, allow_partial=True)
    except ForecastUnavailable as error:
        return {'status': 'unavailable', 'reason': str(error)}
    complete = all(row['status'] == 'ok' for row in phases.values())
    return {'status': 'ok' if complete else 'partial', 'phases': phases,
        'calibration_multipliers': multiplier, 'calibration_note': note}


def _macro(rows, phase):
    def average(field):
        values = [row['phases'][phase][field] for row in rows if row['phases'][phase][field] is not None]
        return mean(values) if values else None
    return {field: average(field) for field in METRICS}


def _summarize(tasks, mode, frequency):
    cohort = [task[mode] for task in tasks if task['frequency'] == frequency
        and task['status'] == 'eligible']
    summary = {}
    for key in COMPARISON_MODELS:
        summary[key] = {'cohort_tasks': len(cohort)}
        for phase in ('selection', 'final'):
            paired = [task for task in cohort if all(task[method].get('phases', {}).get(phase, {}).get('status') == 'ok'
                for method in (key, 'moving_average'))]
            comparable = [task for task in paired if all(task[method]['phases'][phase]['mase'] is not None
                for method in (key, 'moving_average'))]
            summary[key].update({
                f'{phase}_evaluated_tasks': len(paired), f'{phase}_mase_tasks': len(comparable),
                phase: _macro([task[key] for task in comparable], phase),
                f'paired_baseline_{phase}': _macro([task['moving_average'] for task in comparable], phase),
                f'all_evaluated_{phase}': _macro([task[key] for task in paired], phase),
            })
    return summary


def _decision(retrospective, vintage):
    # A fixed monthly configuration must cover the entire paired monthly cohort.
    candidates = [key for key in ETS_CONFIGS if retrospective[key]['cohort_tasks']
        and retrospective[key]['selection_mase_tasks'] == retrospective[key]['cohort_tasks']]
    if not candidates:
        return {'evaluated_ets': None, 'recommend_activation': False,
            'reason': 'No ETS configuration completed the full monthly comparison.'}
    selected = min(candidates, key=lambda key: retrospective[key]['selection']['mase'])
    row = retrospective[selected]
    gain = {}
    for phase in ('selection', 'final'):
        baseline, score = row[f'paired_baseline_{phase}']['mase'], row[phase]['mase']
        gain[phase] = (baseline - score) / baseline if baseline and row[f'{phase}_mase_tasks'] == row['cohort_tasks'] else None
    vintage_complete = (vintage[selected]['final_mase_tasks'] == row['cohort_tasks'])
    vintage_baseline = vintage[selected]['paired_baseline_final']['mase']
    vintage_score = vintage[selected]['final']['mase']
    vintage_gain = (vintage_baseline - vintage_score) / vintage_baseline if vintage_baseline and vintage_score is not None else None
    gains_pass = all(value is not None and value >= ACTIVATION_MARGIN for value in gain.values())
    recommend = gains_pass and vintage_complete and vintage_gain is not None and vintage_gain >= ACTIVATION_MARGIN
    reasons = []
    if not gains_pass:
        reasons.append('The retrospective MASE gain did not reach 5% in both selection and later evaluation.')
    if not vintage_complete:
        reasons.append('Timestamp-restricted history could not support every paired monthly task.')
    elif vintage_gain is None or vintage_gain < ACTIVATION_MARGIN:
        reasons.append('The timestamp-restricted final comparison did not reach the 5% MASE gain.')
    return {'evaluated_ets': selected, 'recommend_activation': recommend,
        'relative_mase_gain': gain, 'timestamp_restricted_final_gain': vintage_gain,
        'reason': ' '.join(reasons) or 'The predefined activation criteria passed.'}


def run_study(history, rows, logs):
    tasks, vintage_cache = [], {}
    snapshot = vintage_builder(rows, logs)
    causes = [('', 'All recorded applications'), *((row['key'], row['label']) for row in history['causes'])]
    for frequency in ('monthly', 'annual'):
        series = [(key, label, *series_for(history, key, frequency)) for key, label in causes]
        supported = {key: available_horizons(values, frequency, key) for key, _, values, _ in series}
        largest = max((h for horizons in supported.values() for h in horizons), default=0)
        for cause, label, values, periods in series:
            for horizon in (1, 2, 3):
                if horizon not in supported[cause]:
                    tasks.append({'series': label, 'frequency': frequency, 'horizon': horizon,
                        'status': 'insufficient_data', 'retrospective': {}, 'timestamp_restricted': {}})
                    continue
                steps = horizon_steps(horizon, frequency)
                origins = phase_origins(len(values), steps, horizon_steps(largest, frequency))

                def training_at(origin):
                    period = periods[origin]
                    cache_key = (period, frequency)
                    if cache_key not in vintage_cache:
                        vintage_cache[cache_key] = snapshot(period, frequency)
                    counts, dates = series_for(vintage_cache[cache_key], cause, frequency)
                    # A category with no known label yet is missing at this origin.
                    if not counts or not any(counts):
                        return []
                    aligned = dict(zip(dates, counts))
                    start = next((index for index, item in enumerate(periods[:origin]) if item in aligned), origin)
                    return [aligned[item] for item in periods[start:origin]]

                frozen_training = {origin: training_at(origin) for origin in origins.values()}
                task = {'series': label, 'frequency': frequency, 'horizon': horizon, 'status': 'eligible',
                    'origins': {phase: periods[origin] for phase, origin in origins.items()},
                    'timestamp_restricted_training_counts': {phase: len(frozen_training[origin])
                        for phase, origin in origins.items()}}
                for mode, provider in (('retrospective', None), ('timestamp_restricted', frozen_training.__getitem__)):
                    task[mode] = {key: _evaluate_row(values, periods, frequency, horizon, key, origins, provider)
                        for key in COMPARISON_MODELS}
                tasks.append(task)

    aggregates = {mode: {frequency: _summarize(tasks, mode, frequency)
        for frequency in ('monthly', 'annual')} for mode in ('retrospective', 'timestamp_restricted')}
    return {
        'as_of': history['as_of'], 'quality': history['quality'],
        'months': series_for(history, '', 'monthly')[1], 'years': series_for(history, '', 'annual')[1],
        'application_timestamps': {
            'created_or_submitted_present': sum(bool(row.get('created_at') or row.get('submitted_at')) for row in rows),
            'applications_with_status_history': len({log['application_id'] for log in logs}),
        },
        'tasks': tasks, 'aggregate': aggregates,
        'decision': _decision(aggregates['retrospective']['monthly'], aggregates['timestamp_restricted']['monthly']),
        'activation_margin': ACTIVATION_MARGIN,
        'snapshot_limit': 'Timestamp filtering uses current surviving rows, status audit events and current certificate '
            'review timestamps. It cannot recover deleted records, historical dates or former certificate labels.',
    }
