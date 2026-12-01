"""Deterministic forecasts of recorded applications, never population mortality.

No fitted model, row, name or document is persisted. Calendar bins and model
selection rules are deliberately explicit so they can be defended and audited.
"""
import hashlib
import json
import math
import random
from collections import Counter, defaultdict
from datetime import date

from django.conf import settings
from django.core.cache import cache
from django.db.models import FilteredRelation, Q
from django.utils import timezone
from rest_framework import serializers

from api.models import BurialApplication
from api.shared.demo_causes import DEMO_CAUSE_NOTE, is_demo_cause
from .cause_analytics import certificate_state, normalize_cause
from .cause_forecasting_engine import analyze_series

VERSION = 'cause-forecast-v5'
LIMITATIONS = [
    'Forecasts are estimates, not guaranteed outcomes, and describe recorded burial-assistance applications by date of death.',
    'Cemetery records may not represent all deaths in Lucena City. These are not citywide mortality rates.',
    'Coverage, record completeness, confirmation practices and burial practices can change the forecasts.',
    'Forecasts do not establish the causes of future deaths, diagnose disease or estimate individual mortality risk.',
    'Small or intermittent datasets can produce unreliable forecasts. Historical validation does not guarantee future performance.',
    'Historical tests use the currently saved record history. Complete historical database snapshots are unavailable.',
    'Zero bins mean no matching database records, not verified absence of deaths. No independent completeness register exists.',
    'Applications are the counting unit. Potential duplicate identities are excluded conservatively; identity cannot be established from these fields alone.',
    'Only capitalization, Unicode composition and whitespace are normalized; clinical synonyms and abbreviations remain distinct.',
    'Category forecasts are fitted independently and need not sum to the total; unconfirmed causes are included only in the total.',
]
class ForecastFilters(serializers.Serializer):
    cause = serializers.CharField(max_length=2000, required=False, allow_blank=True, default='')
    horizon = serializers.IntegerField(min_value=1, max_value=3, default=1)
    demo = serializers.BooleanField(required=False, default=False)

    def validate_cause(self, value):
        return normalize_cause(value)


def month_add(value, offset):
    year, month = divmod(value.year * 12 + value.month - 1 + offset, 12)
    return date(year, month + 1, 1)


def historical_rows(include_availability=False):
    # One bounded-query-count read; a unique application/document_type and a
    # one-to-one review prevent document join multiplication.
    fields = (
        'pk', 'status', 'deceased_name', 'deceased_date_of_birth', 'deceased_date_of_death',
        'certificate__document_file', 'certificate__file_version', 'certificate__cause_review__document_version',
        'certificate__cause_review__verified_at', 'certificate__cause_review__cause_of_death',
        'certificate__cause_review__extracted_cause',
        'certificate__cause_review__scan_message',
    )
    if include_availability:
        fields += ('created_at', 'submitted_at')
    return BurialApplication.objects.annotate(
        certificate=FilteredRelation('documents', condition=Q(documents__document_type='death_certificate')),
    ).order_by('pk').values(*fields).iterator(chunk_size=1000)


def aggregate_history(rows, today):
    """Preserve source rows; exclude ambiguous identities rather than merge people."""
    quality, candidates, ids = Counter(), [], set()
    cutoff = date(max(1, today.year - 20), 1, 1)
    for row in rows:
        quality['source_rows'] += 1
        if row['pk'] in ids:
            quality['duplicate_join_rows'] += 1
            continue
        ids.add(row['pk'])
        if row['status'] in ('cancelled', 'rejected'):
            quality['closed_records'] += 1
            continue
        death, birth = row['deceased_date_of_death'], row['deceased_date_of_birth']
        if not isinstance(death, date) or (birth and (not isinstance(birth, date) or birth > death)):
            quality['invalid_or_missing_dates'] += 1
            continue
        if death > today:
            quality['future_dates'] += 1
            continue
        if death < cutoff:
            quality['outside_analysis_window'] += 1
            continue
        name = normalize_cause(row['deceased_name'])
        # Same name/death day is a possible duplicate, not proof of identity.
        candidates.append((row, (name, death) if name else ('application', row['pk'])))
    identities = Counter(identity for _, identity in candidates)
    counts, labels, first, last = defaultdict(Counter), Counter(), None, None
    for row, identity in candidates:
        if identities[identity] > 1:
            quality['possible_duplicate_records'] += 1
            continue
        death = row['deceased_date_of_death']
        quality['eligible_records'] += 1
        first = min(first, death) if first else death
        last = max(last, death) if last else death
        key = death.strftime('%Y-%m')
        counts[key][''] += 1
        state, cause = certificate_state(row)
        quality[state] += 1
        if state == 'confirmed':
            if is_demo_cause(row.get('certificate__cause_review__scan_message')):
                quality['synthetic_demo_records'] += 1
            counts[key][cause] += 1
            labels[cause] += 1
    monthly, yearly = [], []
    if first:
        current = first.replace(day=1)
        while current <= today.replace(day=1):
            key = current.strftime('%Y-%m')
            monthly.append({'period': key, 'total': counts[key][''],
                'causes': {cause: number for cause, number in counts[key].items() if cause},
                'partial': current == first.replace(day=1) or current == today.replace(day=1)})
            current = month_add(current, 1)
        for year in range(first.year, today.year + 1):
            bins = [row for row in monthly if row['period'].startswith(f'{year:04d}-')]
            total = sum(row['total'] for row in bins)
            causes = Counter()
            for row in bins:
                causes.update(row['causes'])
            previous = yearly[-1]['total'] if yearly and not yearly[-1]['partial'] else None
            partial = year in (first.year, today.year)
            yearly.append({'period': str(year), 'total': total, 'causes': dict(causes), 'partial': partial,
                'yoy_change_percentage': round((total - previous) / previous * 100, 2)
                    if not partial and previous else None})
    return {'as_of': today.isoformat(), 'analysis_window_start': cutoff.isoformat(),
        'date_field': 'BurialApplication.deceased_date_of_death',
        'first_death_date': first.isoformat() if first else None,
        'last_death_date': last.isoformat() if last else None,
        'quality': dict(quality), 'monthly': monthly, 'yearly': yearly,
        'causes': [{'key': key, 'label': key.upper(), 'count': number}
            for key, number in sorted(labels.items(), key=lambda item: (-item[1], item[0]))]}


def leading_forecast_cause(series, selected):
    """Rank only categories estimating the same calendar periods as the chart."""
    if selected['status'] != 'ok':
        return None
    periods = [row['period'] for row in selected['forecast']]
    comparable = [(key, sum(row['value'] for row in result['forecast']))
        for key, result in series.items() if key and result['status'] == 'ok'
        and result['frequency'] == selected['frequency']
        and [row['period'] for row in result['forecast']] == periods]
    comparable.sort(key=lambda row: (-row[1], row[0]))
    return {'label': comparable[0][0].upper(), 'forecast_count': math.floor(comparable[0][1] + .5),
        'scope': 'Among categories with sufficient history and matching forecast periods only; independent forecasts.'} if comparable else None


def synthetic_demo_history(today, months=120, seed=20261129):
    """Build isolated, deterministic monthly demo data; never reads or writes ORM rows."""
    if months < 96:
        raise ValueError('Synthetic forecast fixtures must contain at least 96 months.')
    rng = random.Random(seed)
    current_month = today.replace(day=1)
    # ``months`` counts complete bins between the excluded first and current
    # partial bins, so a 96-month fixture truly contains eight full years.
    first_month = month_add(current_month, -(months + 1))
    labels = ('synthetic cardiovascular condition', 'synthetic respiratory condition',
        'synthetic diabetes condition')
    monthly, counts, first, confirmed_total = [], Counter(), None, 0
    for index in range(months + 2):
        period = month_add(first_month, index)
        seasonal = math.sin(2 * math.pi * (period.month - 1) / 12)
        total = max(5, int(round(28 + .045 * index + 5.2 * seasonal + rng.gauss(0, 3.2))))
        cardio_share = min(.40, max(.22, .29 + .025 * seasonal + rng.gauss(0, .012)))
        cardio = max(1, int(round(total * cardio_share)))
        remaining = max(0, total - cardio)
        respiratory = max(1, int(round(remaining * (.37 + .025 * math.cos(2 * math.pi * (period.month - 1) / 12)))))
        diabetes = max(1, int(round(remaining * .28)))
        causes = {labels[0]: cardio, labels[1]: respiratory, labels[2]: diabetes}
        counts[period.strftime('%Y-%m')] = {'total': total, 'causes': causes}
        first = first or period
        confirmed_total += sum(causes.values())
        monthly.append({'period': period.strftime('%Y-%m'), 'total': total, 'causes': causes,
            'partial': period == first_month or period == current_month})

    yearly = []
    for year in range(first.year, today.year + 1):
        bins = [row for row in monthly if row['period'].startswith(f'{year:04d}-')]
        causes = Counter()
        for row in bins:
            causes.update(row['causes'])
        total = sum(row['total'] for row in bins)
        previous = yearly[-1]['total'] if yearly and not yearly[-1]['partial'] else None
        partial = year in (first.year, today.year)
        yearly.append({'period': str(year), 'total': total, 'causes': dict(causes),
            'partial': partial,
            'yoy_change_percentage': round((total - previous) / previous * 100, 2)
                if not partial and previous else None})
    cause_totals = Counter()
    for row in monthly:
        cause_totals.update(row['causes'])
    total_records = sum(row['total'] for row in monthly)
    return {
        'as_of': today.isoformat(), 'analysis_window_start': first_month.isoformat(),
        'date_field': 'BurialApplication.deceased_date_of_death',
        'first_death_date': first_month.isoformat(), 'last_death_date': today.isoformat(),
        'quality': {'source_rows': total_records, 'eligible_records': total_records,
            'confirmed': confirmed_total, 'not_recorded': max(0, total_records - confirmed_total),
            'synthetic_demo_records': confirmed_total, 'possible_duplicate_records': 0},
        'monthly': monthly, 'yearly': yearly,
        'causes': [{'key': key, 'label': key.upper(), 'count': value}
            for key, value in sorted(cause_totals.items(), key=lambda item: (-item[1], item[0]))],
    }


def synthetic_demo_fixture(today, months=120, seed=20261129):
    """Management-command payload; a marked file fixture, never database rows."""
    return {'provenance': {'is_synthetic': True, 'source': 'generated_demo_fixture',
            'seed': seed, 'notice': 'Synthetic data for software demonstration only; not cemetery observations.'},
        'history': synthetic_demo_history(today, months, seed)}


def forecast_report(cause='', horizon=1, demo=False):
    today = timezone.localdate()
    history = synthetic_demo_history(today) if demo else aggregate_history(historical_rows(), today)
    # Hash cleaned aggregates, including exclusions. Every request detects edits,
    # deletes and version changes without timestamp-only invalidation races.
    fingerprint = hashlib.sha256(json.dumps(history, sort_keys=True).encode()).hexdigest()
    source_key = 'synthetic-demo' if demo else 'database'
    model_key = settings.GRAVETRAK_FORECAST_MODEL
    key = f'{VERSION}:{model_key}:{source_key}:{fingerprint}:{horizon}'
    report = cache.get(key)
    if report is None:
        series = {'': analyze_series(history, '', horizon, model_key=model_key)}
        for category in history['causes']:
            series[category['key']] = analyze_series(history, category['key'], horizon, model_key=model_key)
        report = {'series': series, 'generated_at': timezone.now().isoformat()}
        cache.set(key, report, 300)
    result = report['series'].get(cause) or analyze_series(history, cause, horizon, model_key=model_key)
    warnings = list(LIMITATIONS)
    provenance = {'is_synthetic': bool(demo), 'source': 'generated_demo_fixture' if demo else 'database_records',
        'notice': 'SYNTHETIC DEMO DATA - generated for demonstration only; not real cemetery or medical observations.' if demo else ''}
    if demo:
        warnings.insert(0, provenance['notice'])
    elif history['quality'].get('synthetic_demo_records'):
        warnings.insert(0, DEMO_CAUSE_NOTE)
        warnings.insert(1, 'Cause-specific forecasts may include demonstration labels and have not been '
            'independently validated against medically verified cause-of-death records.')
    if history['quality'].get('possible_duplicate_records'):
        warnings.append(f"Excluded {history['quality']['possible_duplicate_records']} records sharing a normalized name and death date; staff review is required.")
    warnings.append('The first observed month/year and the current month/year are excluded from model fitting. Analysis is limited to the most recent 20 calendar years plus the current year.')
    return {**result, 'cause': cause, 'horizon': horizon, 'history': history,
        'provenance': provenance, 'is_synthetic': bool(demo),
        'options': {'causes': history['causes'], 'horizons': [1, 2, 3]},
        'leading_cause': leading_forecast_cause(report['series'], result), 'generated_at': report['generated_at'],
        'checked_at': timezone.now().isoformat(), 'cache_seconds': 300,
        'warnings': warnings, 'counting_unit': 'Eligible burial-assistance application record',
        'methodology_version': VERSION, 'configured_model': model_key}
