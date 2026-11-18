"""Certificate transcription must not change approval, completeness, or burial state."""
import uuid

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import BurialApplication, BurialDocument, DeathCertificateReview, UserProfile
from api.offices.mayor.cause_of_death import extract_underlying_cause


@pytest.mark.parametrize('text,expected', [
    ('CERTIFICATE OF DEATH\nImmediate cause: Pneumonia\nUnderlying cause: Diabetes mellitus\nII. Other significant conditions: Hypertension', 'Diabetes mellitus'),
    ('Death certificate\nUnderlying cause: c. Lung malignancy 2 years', 'Lung malignancy'),
    ('CERTIFICATE OF DEATH\nUnderlying cause:\nDiabetes mellitus\nAutopsy: No', 'Diabetes mellitus'),
    ('EXAMPLE', ''),
    ('Funeral contract\nUnderlying cause: Diabetes', ''),
    ('CERTIFICATE OF DEATH\nImmediate cause: Pneumonia', ''),
    ('CERTIFICATE OF DEATH\nUnderlying cause: ______\nII. Other significant conditions: Hypertension', ''),
    ('CERTIFICATE OF DEATH\nUnderlying cause: Unknown', ''),
    ('CERTIFICATE OF DEATH\nUnderlying cause: Diabetes\nUnderlying cause: Different entry', ''),
    ('CERTIFICATE OF DEATH\n19b. Underlying cause __________ c. __________', ''),
    ('CERTIFICATE OF DEATH\nUnderlying cause c¢. MOTOR VEHICLE COLLISION (RIDER VS. TRUCK) 2 HOURS', 'MOTOR VEHICLE COLLISION (RIDER VS. TRUCK)'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: c©. Example condition', 'Example condition'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: (c¢). Example condition', 'Example condition'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: C. difficile colitis', 'C. difficile colitis'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: COVID-19', 'COVID-19'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: C3 glomerulopathy', 'C3 glomerulopathy'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: β-thalassemia', 'β-thalassemia'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: Example condition (TYPE 2)', 'Example condition (TYPE 2)'),
    ('CERTIFICATE OF DEATH\nUnderlying cause: c¢. ______', ''),
])
def test_only_one_explicit_readable_underlying_cause_is_suggested(text, expected):
    cause, message = extract_underlying_cause(text)
    assert cause == expected
    assert message


@pytest.fixture
def certificate(db):
    users = {}
    for role in ('mayor', 'user', 'staff', 'planning'):
        user = get_user_model().objects.create_user('cause-' + role)
        UserProfile.objects.create(user=user, role=role)
        users[role] = user
    app = BurialApplication.objects.create(application_id='CAUSE-FIXTURE', deceased_name='Fictional Person',
        deceased_date_of_death=timezone.localdate(), applicant_name='Fictional Applicant', submitted_by=users['user'])
    doc = BurialDocument.objects.create(application=app, document_type='death_certificate',
        document_file=SimpleUploadedFile('certificate.pdf', b'%PDF fixture', content_type='application/pdf'))
    client = APIClient()
    client.force_authenticate(users['mayor'])
    return client, app, doc, users


def post(client, document, action, **values):
    return client.post(f'/api/burial-documents/{document.pk}/{action}-cause-of-death/',
        {'file_version': str(document.file_version), **values}, format='json')


def test_scan_suggests_but_does_not_verify_or_change_workflow(certificate):
    client, app, document, _ = certificate
    before = BurialApplication.objects.values().get(pk=app.pk)
    response = post(client, document, 'scan', text='CERTIFICATE OF DEATH\nUnderlying cause: Diabetes mellitus')
    assert response.status_code == 200, response.data
    result = response.data['document']['cause_of_death']
    assert result['extracted_cause'] == 'Diabetes mellitus'
    assert result['cause_of_death'] == ''
    assert not result['verified']
    assert result['scan_status'] == 'extracted'
    document.refresh_from_db()
    assert document.verification_status == 'pending_review'
    assert not document.verified
    assert BurialApplication.objects.values().get(pk=app.pk) == before
    assert 'no-store' in response['Cache-Control']


def test_unreadable_certificate_allows_manual_confirmation_and_persists(certificate):
    client, app, document, users = certificate
    response = post(client, document, 'scan', text='EXAMPLE')
    assert response.status_code == 200
    assert response.data['document']['cause_of_death']['scan_status'] == 'unreadable'
    response = post(client, document, 'confirm', cause_of_death='  Diabetes mellitus  ')
    assert response.status_code == 200, response.data
    result = response.data['document']['cause_of_death']
    assert result['cause_of_death'] == 'Diabetes mellitus'
    assert result['source'] == 'manual'
    assert result['verified'] and result['verified_at']
    review = DeathCertificateReview.objects.get(document=document)
    assert review.verified_by == users['mayor']
    response = client.get(f'/api/burial-applications/{app.pk}/')
    assert response.status_code == 200
    assert response.data['documents'][0]['cause_of_death']['cause_of_death'] == 'Diabetes mellitus'
    app.refresh_from_db()
    assert app.status == 'pending_review'


def test_confirmed_scan_and_manual_correction_record_the_right_source(certificate):
    client, _, document, _ = certificate
    post(client, document, 'scan', text='CERTIFICATE OF DEATH\nUnderlying cause: Diabetes mellitus')
    response = post(client, document, 'confirm', cause_of_death='Diabetes mellitus')
    assert response.data['document']['cause_of_death']['source'] == 'ocr'
    response = post(client, document, 'confirm', cause_of_death='Corrected transcription')
    assert response.data['document']['cause_of_death']['source'] == 'manual'


def test_late_scan_cannot_overwrite_staff_confirmation(certificate):
    client, _, document, _ = certificate
    post(client, document, 'confirm', cause_of_death='Staff transcription')
    before = DeathCertificateReview.objects.values().get(document=document)
    response = post(client, document, 'scan', text='CERTIFICATE OF DEATH\nUnderlying cause: Different value')
    assert response.status_code == 200
    # updated_at is an implementation timestamp; the clinical value/reviewer stay fixed.
    after = DeathCertificateReview.objects.values().get(document=document)
    for field in ('cause_of_death', 'extracted_cause', 'verified_at', 'verified_by_id', 'source', 'scan_status'):
        assert after[field] == before[field]


def test_failed_reader_and_clearing_a_cause_leave_a_manual_fallback(certificate):
    client, _, document, _ = certificate
    response = post(client, document, 'scan', text='', failed=True)
    assert response.status_code == 200
    assert response.data['document']['cause_of_death']['scan_status'] == 'unreadable'
    post(client, document, 'confirm', cause_of_death='Temporary transcription')
    response = post(client, document, 'confirm', cause_of_death='')
    result = response.data['document']['cause_of_death']
    assert not result['verified'] and result['cause_of_death'] == ''
    assert result['verified_at'] is None and result['source'] == ''


def test_replacement_resets_cause_and_stale_writes_are_rejected(certificate):
    client, app, document, users = certificate
    post(client, document, 'confirm', cause_of_death='Previous certificate cause')
    previous_version = document.file_version
    client.force_authenticate(users['user'])
    response = client.post(f'/api/burial-applications/{app.pk}/upload-documents/', {
        'death_certificate': SimpleUploadedFile('replacement.pdf', b'%PDF replacement', content_type='application/pdf'),
    }, format='multipart')
    assert response.status_code == 200, response.data
    document.refresh_from_db()
    assert document.file_version != previous_version
    assert document.file_name == 'replacement.pdf'
    assert document.file_size == len(b'%PDF replacement')
    assert document.mime_type == 'application/pdf'
    assert not DeathCertificateReview.objects.filter(document=document).exists()
    client.force_authenticate(users['mayor'])
    for action, values in (('confirm', {'cause_of_death': 'Old result'}), ('scan', {'text': 'EXAMPLE'})):
        response = client.post(f'/api/burial-documents/{document.pk}/{action}-cause-of-death/',
            {'file_version': str(previous_version), **values}, format='json')
        assert response.status_code == 409, response.data
    assert not DeathCertificateReview.objects.filter(document=document).exists()


def test_pdf_to_image_replacement_updates_the_preview_metadata(certificate):
    client, app, document, users = certificate
    client.force_authenticate(users['user'])
    image = b'\x89PNG\r\n\x1a\nfixture'
    response = client.post(f'/api/burial-applications/{app.pk}/upload-documents/', {
        'death_certificate': SimpleUploadedFile('new-certificate.png', image, content_type='image/png'),
    }, format='multipart')
    assert response.status_code == 200, response.data
    document.refresh_from_db()
    assert document.file_name == 'new-certificate.png'
    assert document.file_size == len(image)
    assert document.mime_type == 'image/png'


@pytest.mark.parametrize('role', ['user', 'staff', 'planning', None])
def test_only_mayor_reviewers_can_scan_or_confirm(certificate, role):
    client, _, document, users = certificate
    client.force_authenticate(users[role] if role else None)
    for action, values in (('confirm', {'cause_of_death': 'Forbidden'}), ('scan', {'text': 'EXAMPLE'})):
        response = post(client, document, action, **values)
        assert response.status_code in (401, 403)
    assert not DeathCertificateReview.objects.exists()


def test_non_mayor_document_responses_do_not_expose_medical_transcription(certificate):
    client, app, document, users = certificate
    post(client, document, 'confirm', cause_of_death='Private certificate transcription')
    for role in ('user', 'planning'):
        client.force_authenticate(users[role])
        response = client.get(f'/api/burial-applications/{app.pk}/')
        assert response.status_code == 200
        assert response.data['documents'][0]['cause_of_death'] is None
        assert 'Private certificate transcription' not in str(response.data)


@pytest.mark.parametrize('state', ['cancelled', 'rejected'])
def test_closed_applications_cannot_have_their_cause_edited(certificate, state):
    client, app, document, _ = certificate
    app.status = state
    app.save()
    assert post(client, document, 'confirm', cause_of_death='Closed').status_code == 400
    assert post(client, document, 'scan', text='EXAMPLE').status_code == 400
    assert not DeathCertificateReview.objects.exists()


def test_non_certificate_and_invalid_input_cannot_write_a_cause(certificate):
    client, _, document, _ = certificate
    assert post(client, document, 'confirm', cause_of_death='x' * 2001).status_code == 400
    assert client.post(f'/api/burial-documents/{document.pk}/confirm-cause-of-death/',
        {'cause_of_death': 'No source version'}, format='json').status_code == 400
    document.document_type = 'valid_id'
    document.save()
    assert post(client, document, 'confirm', cause_of_death='Wrong document').status_code == 400
    assert not DeathCertificateReview.objects.exists()


def test_missing_cause_does_not_block_existing_document_finalization(certificate):
    client, app, document, _ = certificate
    for kind in BurialDocument.required_document_types():
        if kind == document.document_type:
            continue
        BurialDocument.objects.create(application=app, document_type=kind,
            document_file=SimpleUploadedFile(kind + '.pdf', b'%PDF fixture'), verification_status='complete')
    document.verification_status = 'complete'
    document.save()
    response = client.post(f'/api/burial-applications/{app.pk}/complete-document-review/', {}, format='json')
    assert response.status_code == 200, response.data
    assert response.data['status'] == 'documents_complete'
    assert not DeathCertificateReview.objects.exists()
