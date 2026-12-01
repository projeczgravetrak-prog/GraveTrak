"""Assign synthetic labels only to demo records with an uploaded certificate."""
import json
import random
from collections import Counter

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from api.models import BurialApplication, BurialDocument, DeathCertificateReview
from api.shared.demo_causes import DEMO_CAUSE_MARKER, DEMO_CAUSE_NOTE

CAUSES = (
    'Pneumonia', 'Diabetes mellitus', 'Acute myocardial infarction',
    'Cerebrovascular disease', 'Chronic kidney disease',
    'Chronic obstructive pulmonary disease', 'Septicemia', 'Lung cancer',
)


class Command(BaseCommand):
    help = 'Preview or fill blank causes in explicitly fictional demo records. Never use on real records.'

    def add_arguments(self, parser):
        parser.add_argument('--apply', action='store_true')
        parser.add_argument('--demo-only', action='store_true', help='Confirm that all target records are fictional demo data.')
        parser.add_argument('--seed', type=int, default=20261122)

    @transaction.atomic
    def handle(self, *args, **options):
        if options['apply'] and (not settings.DEBUG or not options['demo_only']):
            raise CommandError('Applying synthetic causes requires DEBUG=True and --demo-only. No changes made.')
        applications = BurialApplication.objects.order_by('pk')
        if options['apply']:
            applications = applications.select_for_update()
        statuses = dict(applications.values_list('pk', 'status'))
        documents = BurialDocument.objects.filter(document_type='death_certificate').order_by('pk').select_related('cause_review')
        if options['apply']:
            documents = documents.select_for_update(of=('self',))
        coverage, distribution, changes = Counter(), Counter(), []
        stamp = timezone.now()
        for document in documents:
            coverage['certificate_rows'] += 1
            if statuses[document.application_id] in ('cancelled', 'rejected'):
                coverage['skipped_closed'] += 1
                continue
            if not document.document_file:
                coverage['skipped_empty_file'] += 1
                continue
            try:
                review = document.cause_review
            except DeathCertificateReview.DoesNotExist:
                review = None
            # Preserve every nonempty existing cause, including unconfirmed and
            # stale reviews. Seeding must never replace a user's transcription.
            if review and review.cause_of_death.strip():
                coverage['preserved_nonempty'] += 1
                continue
            cause = random.Random(f"{options['seed']}:{document.application_id}").choice(CAUSES)
            distribution[cause] += 1
            changes.append({'application_id': document.application_id, 'document_id': document.pk,
                'cause': cause, 'created': review is None})
            if options['apply']:
                DeathCertificateReview.objects.update_or_create(document=document, defaults={
                    'document_version': document.file_version, 'cause_of_death': cause,
                    'extracted_cause': '', 'scan_status': 'not_scanned',
                    'scan_message': f'{DEMO_CAUSE_MARKER} {DEMO_CAUSE_NOTE}',
                    # Blank source and no reviewer: never attribute a synthetic
                    # assignment to OCR, a manual transcription, or a staff user.
                    'source': '', 'verified_by': None, 'verified_at': stamp,
                    'scanned_at': None,
                })
        report = {'mode': 'applied' if options['apply'] else 'preview', 'synthetic_demo': True,
            'seed': options['seed'], 'applications': len(statuses),
            'missing_certificate': len(statuses) - coverage['certificate_rows'],
            'assigned': len(changes), **dict(coverage), 'distribution': dict(sorted(distribution.items())),
            'note': DEMO_CAUSE_NOTE,
            'dates_and_documents_unchanged': True, 'notifications_sent': 0}
        self.stdout.write(json.dumps(report, indent=2))
