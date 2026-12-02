"""The Mayor's polling list stays small while document review remains complete."""
from datetime import date, datetime, timezone

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialDocument, BurialPlot, MayorRecordArchive, UserProfile


URL = '/api/burial-applications/'


@pytest.fixture
def workspace(db):
    mayor = get_user_model().objects.create_user('workspace-mayor')
    UserProfile.objects.create(user=mayor, role='mayor')
    client = APIClient()
    client.force_authenticate(mayor)
    return client, mayor


def application(number, owner=None, assigned=False):
    app = BurialApplication.objects.create(
        application_id=f'WORKSPACE-{number}', deceased_name='Fixture Person',
        applicant_name='Fixture Applicant', applicant_address='Fixture Address',
        deceased_date_of_death=date(2026, 1, 1), submitted_by=owner,
    )
    BurialDocument.objects.bulk_create([BurialDocument(
        application=app, document_type='death_certificate',
        document_file='fixtures/certificate.pdf', verification_note='Fixture review note',
    )])
    if assigned:
        plot = BurialPlot.objects.create(plot_id=f'WORKSPACE-PLOT-{number}',
                                         section='A', plot_number=number,
                                         occupied_by_application=app)
        app.assigned_plot = plot
        app.save(update_fields=['assigned_plot'])
    return app


def test_workspace_keeps_queue_fields_and_detail_keeps_documents(workspace):
    client, mayor = workspace
    app = application(1, mayor)
    full = client.get(URL).json()[0]
    compact = client.get(URL, {'view': 'workspace'}).json()[0]
    assert compact == {key: value for key, value in full.items()
                       if key not in {'documents', 'document_completeness'}}
    detail = client.get(f'{URL}{app.pk}/').json()
    assert detail['documents'][0]['verification_note'] == 'Fixture review note'
    assert 'cause_of_death' in detail['documents'][0]
    assert 'document_completeness' in detail


def test_workspace_queries_do_not_grow_with_documents_or_assigned_plots(workspace):
    client, _ = workspace
    application(1, assigned=True)
    with CaptureQueriesContext(connection) as first:
        response = client.get(URL, {'view': 'workspace'})
    assert response.status_code == 200
    for number in range(2, 22):
        application(number, assigned=True)
    with CaptureQueriesContext(connection) as many:
        response = client.get(URL, {'view': 'workspace'})
    assert response.status_code == 200
    assert len(response.data) == 21
    assert len(many) == len(first)
    assert not any('FROM "api_burialdocument"' in query['sql'] for query in many)
    assert response.data[0]['assigned_plot_info']['occupant']['name'] == 'Fixture Person'


def test_workspace_option_preserves_citizen_scope_and_document_list(workspace):
    client, mayor = workspace
    citizen = get_user_model().objects.create_user('workspace-citizen')
    UserProfile.objects.create(user=citizen, role='user')
    own = application(1, citizen)
    application(2, mayor)
    client.force_authenticate(citizen)
    response = client.get(URL, {'view': 'workspace'})
    assert response.status_code == 200
    assert [row['id'] for row in response.data] == [own.pk]
    assert 'documents' in response.data[0]


def test_workspace_requires_authentication(db):
    assert APIClient().get(URL, {'view': 'workspace'}).status_code == 401


def test_queue_page_totals_search_and_archived_records(workspace):
    client, mayor = workspace
    for number in range(1, 30):
        application(number, assigned=number % 2 == 0)
    wanted = application(40)
    BurialApplication.objects.filter(pk=wanted.pk).update(
        applicant_name='Jos\u00e9 Cruz', applicant_address='Lucena City',
        submitted_at=datetime(2026, 12, 1, 16, 15, tzinfo=timezone.utc),
    )
    archived = application(41)
    BurialApplication.objects.filter(pk=archived.pk).update(status='completed')
    MayorRecordArchive.objects.create(application=archived, archived_by=mayor, archived_by_name='CMO')
    visible = application(42)
    BurialApplication.objects.filter(pk=visible.pk).update(status='completed')

    page1 = client.get(URL, {'view': 'queue', 'stage': 'pending'}).json()
    page2 = client.get(URL, {'view': 'queue', 'stage': 'pending', 'page': 2}).json()
    assert (page1['count'], page1['page_size'], page1['pages']) == (30, 25, 2)
    assert len(page1['results']) == 25
    assert len(page2['results']) == 5
    assert not {app['id'] for app in page1['results']}.intersection(app['id'] for app in page2['results'])
    assert page1['total_active'] == 30
    assert page1['total_finalized'] == 1
    assert all('documents' not in app for app in page1['results'])

    filtered = client.get(URL, {'view': 'queue', 'stage': 'pending', 'start': '2026-12-02',
                                'end': '2026-12-02', 'search': 'jose lucena'}).json()
    assert filtered['counts']['pending'] == 1
    assert filtered['total_active'] == 30
    assert [app['id'] for app in filtered['results']] == [wanted.pk]
    identity = client.get(URL, {'view': 'queue', 'stage': 'all', 'search': 'Lucena',
                                'identity_only': 'true'}).json()
    assert identity['results'] == []
    completed = client.get(URL, {'view': 'queue', 'stage': 'completed'}).json()
    assert [app['id'] for app in completed['results']] == [visible.pk]


def test_queue_requires_mayor_role(workspace):
    client, _ = workspace
    citizen = get_user_model().objects.create_user('queue-citizen')
    UserProfile.objects.create(user=citizen, role='user')
    client.force_authenticate(citizen)
    assert client.get(URL, {'view': 'queue'}).status_code == 403
    assert client.get(URL + 'workspace-revision/').status_code == 403
