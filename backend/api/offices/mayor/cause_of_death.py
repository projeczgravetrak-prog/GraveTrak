"""Conservative transcription: read an explicitly labelled underlying cause; never diagnose."""
import re

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from api.models import BurialApplication, BurialDocument, DeathCertificateReview
from api.shared.permissions import has_capability
from api.shared.roles import is_mayor


class StaleCertificate(APIException):
    status_code = 409
    default_detail = 'The death certificate was replaced. Reopen the application to review the current file.'


class ScanInput(serializers.Serializer):
    file_version = serializers.UUIDField()
    text = serializers.CharField(max_length=100000, allow_blank=True, trim_whitespace=False)
    failed = serializers.BooleanField(default=False)


class CauseInput(serializers.Serializer):
    file_version = serializers.UUIDField()
    cause_of_death = serializers.CharField(max_length=2000, allow_blank=True)


STOP = re.compile(r'\b(interval|other significant|contributing|maternal|autopsy|attendant|certification|antecedent|immediate|19\s*[cd])\b', re.I)


def extract_underlying_cause(text):
    """Missing, ambiguous, neonatal-only and illegible entries require staff transcription.

    Only the labelled underlying-cause entry is considered. We do not select a
    disease from other medical fields or turn terminal mechanisms into diagnoses.
    """
    text = text.replace('\r', '\n')
    if not re.search(r'\b(?:certificate\s+of\s+death|death\s+certificate)\b', text, re.I):
        return '', 'Unable to identify a death certificate. Check the document and enter the cause manually if readable.'
    lines = [re.sub(r'[ \t]+', ' ', line).strip() for line in text.splitlines() if line.strip()]
    candidates = []
    for index, line in enumerate(lines):
        match = re.search(r'\bunderlying\s+cause\b', line, re.I)
        if not match:
            continue
        value = line[match.end():]
        # A value can follow the label on the next line in scanned forms.
        if not value.strip(' _.:|-') and index + 1 < len(lines):
            value = lines[index + 1]
        # The printed lower-case row marker c. can be duplicated by OCR as c¢.
        # or c©. Strip that bounded form marker only; preserve cause initials,
        # numbers, non-ASCII letters and medical punctuation in the actual value.
        value = re.sub(r'^\s*[:._|\-\s]*(?:\(?c[¢©]?\)?[.)]\s*)?', '', value)
        value = STOP.split(value, maxsplit=1)[0]
        value = re.split(r'\s{2,}|\s[|]\s', value, maxsplit=1)[0]
        value = re.sub(r'[_|]+', ' ', value).strip(' .:;-')
        # Durations belong to a separate column, not the cause entry.
        value = re.sub(r'\s+\d+(?:\.\d+)?\s*(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s*$', '', value, flags=re.I).strip()
        if (len(value) < 3 or len(value) > 2000 or not re.search(r'[A-Za-z]{3}', value)
                or re.fullmatch(r'(?:n/?a|none|unknown|not\s+(?:stated|recorded|applicable)|illegible|example|sample)', value, re.I)):
            continue
        candidates.append(value)
    if len(candidates) != 1:
        return '', 'Unable to read a clear underlying cause. Compare the certificate and enter it manually.'
    return candidates[0], 'Read from the certificate. Compare with the original and confirm before use.'


def serialize_cause(document):
    from api.shared.demo_causes import is_demo_cause
    try:
        review = document.cause_review
    except DeathCertificateReview.DoesNotExist:
        review = None
    if review is None or review.document_version != document.file_version:
        return {'scan_status': 'not_scanned', 'extracted_cause': '', 'cause_of_death': '',
                'scan_message': '', 'source': '', 'verified': False, 'verified_by': None,
                'verified_at': None, 'scanned_at': None, 'is_demo': False}
    return {
        'scan_status': review.scan_status, 'extracted_cause': review.extracted_cause,
        'cause_of_death': review.cause_of_death, 'scan_message': review.scan_message,
        'source': review.source, 'verified': bool(review.verified_at and review.cause_of_death),
        'verified_by': str(review.verified_by) if review.verified_by_id else None,
        'verified_at': review.verified_at, 'scanned_at': review.scanned_at,
        'is_demo': is_demo_cause(review.scan_message),
    }


@transaction.atomic
def update_cause(document_id, payload, user, *, scan=False):
    if not is_mayor(user) or not has_capability(user, 'review_documents'):
        raise PermissionDenied('Only authorized Mayor’s Office reviewers can record the cause of death.')
    # Upload/replacement takes the application lock before the document lock.
    # Use the same order to avoid deadlocks with a simultaneous staff save.
    application_id = BurialDocument.objects.values_list('application_id', flat=True).get(pk=document_id)
    application = BurialApplication.objects.select_for_update().get(pk=application_id)
    document = BurialDocument.objects.select_for_update().get(pk=document_id)
    if document.document_type != BurialDocument.DocumentType.DEATH_CERTIFICATE:
        raise ValidationError({'detail': 'Cause of death can only be recorded from the death certificate.'})
    if application.status in ('cancelled', 'rejected'):
        raise ValidationError({'detail': 'This application is closed. Its recorded details are read-only.'})
    if payload['file_version'] != document.file_version:
        raise StaleCertificate()
    review, _ = DeathCertificateReview.objects.get_or_create(document=document,
        defaults={'document_version': document.file_version})
    if scan:
        # A late scan or retry must never overwrite a staff-confirmed value.
        if not review.verified_at:
            cause, message = extract_underlying_cause(payload['text']) if not payload['failed'] else (
                '', 'Unable to read this file automatically. Check the certificate and enter the cause manually.')
            review.extracted_cause = cause
            review.scan_status = 'extracted' if cause else 'unreadable'
            review.scan_message = message
            review.scanned_at = timezone.now()
    else:
        cause = payload['cause_of_death'].strip()
        from api.shared.demo_causes import is_demo_cause
        if is_demo_cause(review.scan_message):
            review.scan_message = ''
        review.cause_of_death = cause
        review.source = ('ocr' if cause == review.extracted_cause else 'manual') if cause else ''
        review.verified_by = user if cause else None
        review.verified_at = timezone.now() if cause else None
    review.save()
    # Return a fresh relation rather than a cached, pre-update OneToOne value.
    return BurialDocument.objects.select_related('cause_review__verified_by').get(pk=document.pk)
