import io
import json
from datetime import date

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings
from django.utils import timezone

from api.models import BurialApplication, BurialDocument, DeathCertificateReview
from api.offices.mayor.cause_analytics import CauseAnalyticsFilters, cause_of_death_analytics
from api.offices.mayor.cause_forecasting import aggregate_history, historical_rows
from api.offices.mayor.cause_of_death import serialize_cause
from api.shared.demo_causes import DEMO_CAUSE_MARKER, is_demo_cause


def fixture(index, *, file='fixture.pdf', status='pending_review', certificate=True):
    app = BurialApplication.objects.create(application_id=f'DEMO-CAUSE-{index}', deceased_name=f'Fictional person {index}',
        deceased_date_of_death=date(timezone.localdate().year, 1, 1), applicant_name='Fixture', status=status)
    doc = None
    if certificate:
        doc = BurialDocument(application=app, document_type='death_certificate', document_file=file)
        BurialDocument.objects.bulk_create([doc])
    return app, doc


def run(**options):
    output = io.StringIO()
    call_command('populate_demo_causes', stdout=output, **options)
    return json.loads(output.getvalue())


@pytest.mark.django_db
def test_preview_has_no_writes_and_seed_is_reproducible():
    fixture(1)
    preview = run(seed=7)
    assert preview['mode'] == 'preview' and preview['assigned'] == 1
    assert DeathCertificateReview.objects.count() == 0
    with override_settings(DEBUG=True):
        applied = run(apply=True, demo_only=True, seed=7)
    assert preview['distribution'] == applied['distribution']


@pytest.mark.django_db
@pytest.mark.parametrize('debug,confirmed', [(False, True), (True, False), (False, False)])
def test_apply_requires_explicit_demo_confirmation_and_debug(debug, confirmed):
    fixture(1)
    with override_settings(DEBUG=debug), pytest.raises(CommandError):
        run(apply=True, demo_only=confirmed)
    assert DeathCertificateReview.objects.count() == 0


@pytest.mark.django_db
def test_fill_preserves_nonempty_reviews_files_dates_statuses_and_reruns():
    app, doc = fixture(1)
    _, saved = fixture(2)
    original = DeathCertificateReview.objects.create(document=saved, document_version=saved.file_version,
        cause_of_death='Existing recorded wording', verified_at=timezone.now())
    original_review = dict(DeathCertificateReview.objects.filter(pk=original.pk).values().get())
    applications_before = list(BurialApplication.objects.order_by('pk').values())
    documents_before = list(BurialDocument.objects.order_by('pk').values())
    with override_settings(DEBUG=True):
        result = run(apply=True, demo_only=True)
        rerun = run(apply=True, demo_only=True, seed=99)
    assert result['assigned'] == 1 and result['preserved_nonempty'] == 1
    assert rerun['assigned'] == 0 and rerun['preserved_nonempty'] == 2
    review = DeathCertificateReview.objects.get(document=doc)
    assert is_demo_cause(review.scan_message)
    assert review.source == '' and review.verified_by_id is None
    assert list(BurialApplication.objects.order_by('pk').values()) == applications_before
    assert list(BurialDocument.objects.order_by('pk').values()) == documents_before
    assert DeathCertificateReview.objects.filter(pk=original.pk).values().get() == original_review
    assert serialize_cause(BurialDocument.objects.get(pk=doc.pk))['is_demo'] is True


@pytest.mark.django_db
def test_missing_certificates_empty_files_and_closed_applications_are_skipped():
    fixture(1, certificate=False)
    fixture(2, file='')
    fixture(3, status='cancelled')
    fixture(4, status='rejected')
    with override_settings(DEBUG=True):
        result = run(apply=True, demo_only=True)
    assert result['assigned'] == 0
    assert result['missing_certificate'] == result['skipped_empty_file'] == 1
    assert result['skipped_closed'] == 2


@pytest.mark.django_db
def test_analytics_and_forecast_history_expose_synthetic_provenance():
    fixture(1)
    with override_settings(DEBUG=True):
        run(apply=True, demo_only=True)
    filters = CauseAnalyticsFilters(data={})
    assert filters.is_valid()
    analytics = cause_of_death_analytics(filters.validated_data)
    assert analytics['summary']['chart_records'] == 1
    assert analytics['provenance']['synthetic_demo_records'] == 1
    assert 'randomly assigned' in analytics['provenance']['note']
    history = aggregate_history(historical_rows(), timezone.localdate())
    assert history['quality']['synthetic_demo_records'] == 1
    assert DEMO_CAUSE_MARKER not in str(history)  # Internal marker is not a medical category.
