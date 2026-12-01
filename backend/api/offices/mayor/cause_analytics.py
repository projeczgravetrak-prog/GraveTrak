"""Aggregate confirmed certificate transcriptions; never infer a medical cause."""
import calendar
import re
import unicodedata
from collections import Counter
from datetime import date

from django.db.models import FilteredRelation, Q
from django.db.models.functions import ExtractYear
from django.utils import timezone
from rest_framework import serializers

from api.models import BurialApplication
from api.shared.demo_causes import DEMO_CAUSE_NOTE, is_demo_cause


AGE_GROUPS = [(str(age), f'{age}\u2013{age + 9}' if age < 90 else '90+') for age in range(0, 100, 10)]
SEXES = [('M', 'Male'), ('F', 'Female'), ('O', 'Other'), ('unknown', 'Not recorded')]
UNKNOWN_CAUSES = {'unknown', 'not recorded', 'not stated', 'not applicable', 'n/a', 'na', 'none', 'illegible', 'undetermined'}
MAX_RANGE_YEARS = 10


class CauseAnalyticsFilters(serializers.Serializer):
    period = serializers.ChoiceField(choices=['custom', 'all'], default='custom')
    start_date = serializers.DateField(required=False)
    end_date = serializers.DateField(required=False)
    cause = serializers.CharField(max_length=2000, required=False, allow_blank=True, default='')
    age_group = serializers.ChoiceField(choices=['all', 'unknown'] + [key for key, _ in AGE_GROUPS], default='all')
    sex = serializers.ChoiceField(choices=['all'] + [key for key, _ in SEXES], default='all')

    def validate(self, data):
        today = timezone.localdate()
        if data['period'] == 'all':
            first_death = eligible_applications(today).order_by('deceased_date_of_death').values_list(
                'deceased_date_of_death', flat=True).first()
            data.update(start_date=first_death or date(today.year, 1, 1),
                        end_date=today, cause=normalize_cause(data['cause']))
            return data
        start = data.setdefault('start_date', date(today.year, 1, 1))
        end = data.setdefault('end_date', today)
        if start > end:
            raise serializers.ValidationError('Start date must be on or before end date.')
        if end > today:
            raise serializers.ValidationError('Choose a period ending today or earlier.')
        earliest_year = end.year - MAX_RANGE_YEARS
        earliest = date(earliest_year, end.month, min(end.day, calendar.monthrange(earliest_year, end.month)[1])) if earliest_year >= 1 else date.min
        if start < earliest:
            raise serializers.ValidationError('Choose a period of up to 10 years.')
        data['cause'] = normalize_cause(data['cause'])
        return data


def normalize_cause(value):
    # Case and whitespace only: clinical synonyms, abbreviations and spelling
    # differences require a separate, reviewed classification process.
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFC', value or '')).strip().casefold()


def age_group(birth, death, recorded_age):
    if birth:
        if birth > death:
            return 'unknown'
        age = death.year - birth.year - ((death.month, death.day) < (birth.month, birth.day))
    else:
        age = recorded_age
    if not isinstance(age, int) or age < 0:
        return 'unknown'
    return str(min(90, age // 10 * 10))


def certificate_state(row):
    current = bool(row['certificate__document_file'] and row['certificate__file_version'] and
        row['certificate__cause_review__document_version'] == row['certificate__file_version'])
    if current:
        cause = normalize_cause(row['certificate__cause_review__cause_of_death'])
        if row['certificate__cause_review__verified_at'] and cause and cause not in UNKNOWN_CAUSES:
            return 'confirmed', cause
        suggestion = normalize_cause(row['certificate__cause_review__extracted_cause'])
        if suggestion and suggestion not in UNKNOWN_CAUSES and not row['certificate__cause_review__verified_at']:
            return 'for_confirmation', ''
    return 'not_recorded', ''


def eligible_applications(today):
    # Retained historical applications remain useful even when archived. Closed
    # rejected/cancelled applications and future deaths are not this cohort.
    return BurialApplication.objects.exclude(status__in=['cancelled', 'rejected']).filter(
        deceased_date_of_death__lte=today)


def cause_of_death_analytics(filters):
    today = timezone.localdate()
    start, end = filters['start_date'], filters['end_date']
    base = eligible_applications(today)
    years = list(base.annotate(year=ExtractYear('deceased_date_of_death')).order_by('-year').values_list('year', flat=True).distinct())
    years = sorted(set(years + [today.year]), reverse=True)
    rows = base.filter(deceased_date_of_death__range=(start, end)).annotate(
        certificate=FilteredRelation('documents', condition=Q(documents__document_type='death_certificate')),
    ).order_by('pk').values(
        'deceased_date_of_birth', 'deceased_date_of_death', 'deceased_age', 'deceased_gender',
        'certificate__document_file', 'certificate__file_version', 'certificate__cause_review__document_version',
        'certificate__cause_review__verified_at', 'certificate__cause_review__cause_of_death',
        'certificate__cause_review__extracted_cause',
        'certificate__cause_review__scan_message',
    )
    coverage = Counter()
    causes, ages, sexes, months, by_sex, monthly_totals = Counter(), Counter(), Counter(), Counter(), Counter(), Counter()
    available_causes = Counter()
    demo_records = 0
    for row in rows.iterator(chunk_size=1000):
        death = row['deceased_date_of_death']
        age = age_group(row['deceased_date_of_birth'], death, row['deceased_age'])
        sex = row['deceased_gender'] if row['deceased_gender'] in dict(SEXES) else 'unknown'
        state, cause = certificate_state(row)
        if state == 'confirmed':
            available_causes[cause] += 1
        if filters['age_group'] != 'all' and filters['age_group'] != age:
            continue
        if filters['sex'] != 'all' and filters['sex'] != sex:
            continue
        coverage['total'] += 1
        coverage[state] += 1
        if state != 'confirmed' or (filters['cause'] and filters['cause'] != cause):
            continue
        causes[cause] += 1
        if is_demo_cause(row['certificate__cause_review__scan_message']):
            demo_records += 1
        ages[age] += 1
        sexes[sex] += 1
        by_sex[(cause, sex)] += 1
        months[(death.strftime('%Y-%m'), cause)] += 1
        monthly_totals[death.strftime('%Y-%m')] += 1

    ranked = sorted(causes, key=lambda cause: (-causes[cause], cause))
    total = sum(causes.values())
    def cause_row(cause):
        return {'key': cause, 'label': cause.upper(), 'count': causes[cause],
                'percentage': round(causes[cause] * 100 / total, 1) if total else 0}

    trend_causes = ranked[:3]
    trend = []
    year, month = start.year, start.month
    while (year, month) <= (end.year, end.month):
        key = f'{year:04d}-{month:02d}'
        first, last = date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])
        trend.append({'key': key, 'label': f'{calendar.month_abbr[month]} {year}',
            'partial': start > first or end < last, 'total': monthly_totals[key],
            'values': {cause: months[(key, cause)] for cause in trend_causes}})
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)

    return {
        'provenance': {'synthetic_demo_records': demo_records, 'note': DEMO_CAUSE_NOTE if demo_records else ''},
        'as_of': today.isoformat(), 'available_years': years,
        'filters': {**filters, 'start_date': start.isoformat(), 'end_date': end.isoformat()},
        'options': {
            'causes': [{'key': key, 'label': key.upper()} for key in sorted(available_causes)],
            'age_groups': [{'key': key, 'label': label} for key, label in AGE_GROUPS] + [{'key': 'unknown', 'label': 'Not recorded'}],
            'sexes': [{'key': key, 'label': label} for key, label in SEXES],
        },
        'summary': {'chart_records': total, 'distinct_causes': len(ranked),
            'cohort_records': coverage['total'], 'confirmed': coverage['confirmed'],
            'for_confirmation': coverage['for_confirmation'], 'not_recorded': coverage['not_recorded'],
            'coverage_percentage': round(coverage['confirmed'] * 100 / coverage['total'], 1) if coverage['total'] else 0,
            'missing_age': ages['unknown'], 'missing_sex': sexes['unknown']},
        'trend': {'series': [cause_row(cause) for cause in trend_causes], 'rows': trend,
                  'other_records': sum(causes[cause] for cause in ranked[3:])},
        'top_causes': [cause_row(cause) for cause in ranked[:10]],
        'other_cause_records': sum(causes[cause] for cause in ranked[10:]),
        'ages': [{'key': key, 'label': label, 'count': ages[key]} for key, label in AGE_GROUPS] + [
            {'key': 'unknown', 'label': 'Not recorded', 'count': ages['unknown']}],
        'sexes': [{'key': key, 'label': label, 'count': sexes[key]} for key, label in SEXES],
        'cause_by_sex': [{**cause_row(cause), 'values': {key: by_sex[(cause, key)] for key, _ in SEXES}} for cause in ranked[:5]],
        'other_sex_chart_records': sum(causes[cause] for cause in ranked[5:]),
    }
