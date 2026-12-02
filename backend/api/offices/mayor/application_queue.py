"""CMO application stages, filters and pagination."""

from datetime import datetime, time
from unicodedata import normalize
import re
from zoneinfo import ZoneInfo

from django.core.paginator import Paginator
from django.db.models import Count, Exists, OuterRef, Q
from django.db.models.functions import Coalesce, Lower
from rest_framework import serializers

from api.models import MayorRecordArchive


STAGES = {
    'pending': ('pending_review', 'action_required', 'pending', 'review'),
    'approved': ('approved', 'documents_complete'),
    'scheduled': ('scheduled', 'for_interview'),
    'completed': ('slot_assigned', 'fully_approved', 'completed'),
    'cancelled': ('cancelled', 'rejected'),
}
SEARCH_FIELDS = (
    'applicant_name', 'deceased_name', 'application_id', 'applicant_address', 'applicant_contact_email',
)
ACCENTS = re.compile(r'[\u0300-\u036f]')
MANILA = ZoneInfo('Asia/Manila')


class ApplicationQueueFilters(serializers.Serializer):
    stage = serializers.ChoiceField(choices=(*STAGES, 'all'), default='pending')
    search = serializers.CharField(max_length=200, allow_blank=True, default='')
    identity_only = serializers.BooleanField(default=False)
    start = serializers.DateField(required=False)
    end = serializers.DateField(required=False)
    order = serializers.ChoiceField(choices=('newest', 'oldest'), default='newest')
    page = serializers.IntegerField(min_value=1, default=1)

    def validate(self, fields):
        if fields.get('start') and fields.get('end') and fields['start'] > fields['end']:
            raise serializers.ValidationError('The start date must be on or before the end date.')
        return fields


def normalized(value):
    return ACCENTS.sub('', normalize('NFD', str(value or ''))).lower().strip()


def stage_counts(queryset):
    by_status = dict(queryset.order_by().values_list('queue_status').annotate(total=Count('pk')))
    return {stage: sum(by_status.get(status, 0) for status in statuses) for stage, statuses in STAGES.items()}


def get_application_queue(queryset, query_params):
    filters = ApplicationQueueFilters(data=query_params)
    filters.is_valid(raise_exception=True)
    params = filters.validated_data
    archive = MayorRecordArchive.objects.filter(application_id=OuterRef('pk'), restored_at__isnull=True)
    active = queryset.annotate(queue_status=Lower('status'), queue_date=Coalesce('submitted_at', 'created_at')).exclude(
        Q(queue_status__in=STAGES['completed'] + STAGES['cancelled']) & Exists(archive),
    )
    totals = stage_counts(active)
    filtered = active
    if params.get('start'):
        filtered = filtered.filter(queue_date__gte=datetime.combine(params['start'], time.min, MANILA))
    if params.get('end'):
        filtered = filtered.filter(queue_date__lte=datetime.combine(params['end'], time.max, MANILA))
    if params['search']:
        terms = normalized(params['search']).split()
        matching = []
        # Search a projection on the server so diacritics and multi-field search
        # match the existing Office UI without sending all records to the browser.
        columns = SEARCH_FIELDS[:3] if params['identity_only'] else SEARCH_FIELDS
        for pk, *fields in filtered.order_by().values_list('pk', *columns):
            haystack = ' '.join(map(normalized, fields))
            if all(term in haystack for term in terms):
                matching.append(pk)
        filtered = filtered.filter(pk__in=matching)
    counts = totals if filtered is active else stage_counts(filtered)
    prefix = '-' if params['order'] == 'newest' else ''
    statuses = STAGES.get(params['stage'])
    rows = filtered.filter(queue_status__in=statuses) if statuses else filtered
    rows = rows.order_by(
        prefix + 'queue_date', prefix + 'created_at', prefix + 'id',
    )
    paginator = Paginator(rows, 25)
    page = paginator.get_page(params['page'])
    return page, {
        'counts': counts, 'total_active': sum(totals[key] for key in ('pending', 'approved', 'scheduled')),
        'total_finalized': totals['completed'], 'count': paginator.count,
        'page': page.number, 'page_size': paginator.per_page, 'pages': paginator.num_pages,
    }
