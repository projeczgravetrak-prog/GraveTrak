"""Synthetic analytics data on a disposable SQLite API; no real records/messages."""
import json
import os
from datetime import date, timedelta
from pathlib import Path
import tempfile
import uuid

os.environ['DJANGO_SETTINGS_MODULE'] = 'gravetrak_backend.pytest_settings'
os.environ['GRAVETRAK_TEST_DB_ENGINE'] = 'sqlite'
from django.conf import settings

root = Path(__file__).resolve().parents[1]
output = root / '.tmp/cause-analytics-browser'
output.mkdir(parents=True, exist_ok=True)
fixture = Path(tempfile.mkdtemp(dir=output))
settings.DATABASES['default']['NAME'] = fixture / 'fixture.sqlite3'
settings.STORAGES['default'] = {'BACKEND': 'django.core.files.storage.FileSystemStorage'}
settings.MEDIA_ROOT = fixture / 'media'
import django
django.setup()
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.utils import timezone
from rest_framework.authtoken.models import Token
from api.models import BurialApplication, BurialDocument, DeathCertificateReview, UserProfile


call_command('migrate', verbosity=0, interactive=False)
mayor = get_user_model().objects.create_user('analytics-review@example.test', first_name='Fictional', last_name='Reviewer')
UserProfile.objects.create(user=mayor, role='mayor')
today = timezone.localdate()


def add(name, cause, age, sex, month, state='confirmed', status='pending_review', death=None):
    app = BurialApplication.objects.create(application_id='ANALYTICS-' + name, deceased_name='Fictional ' + name,
        applicant_name='Fictional Applicant', deceased_date_of_death=death or date(today.year, min(month, today.month), 1),
        deceased_age=age, deceased_gender=sex, status=status)
    doc = BurialDocument(application=app, document_type='death_certificate', document_file='fixtures/certificate.pdf')
    BurialDocument.objects.bulk_create([doc])
    if state != 'missing':
        DeathCertificateReview.objects.create(document=doc,
            document_version=uuid.uuid4() if state == 'stale' else doc.file_version,
            cause_of_death=cause if state != 'suggestion' else '',
            extracted_cause=cause if state == 'suggestion' else '',
            scan_status='extracted' if state == 'suggestion' else 'not_scanned',
            verified_at=None if state == 'suggestion' else timezone.now(),
            verified_by=None if state == 'suggestion' else mayor)
    return doc


add('D1', 'Diabetes mellitus', 65, 'F', 1)
add('D2', ' DIABETES   MELLITUS ', 65, 'F', 12)
add('D3', 'Diabetes mellitus', 45, 'M', 2)
add('H1', 'Acute myocardial infarction', 75, 'M', 3)
add('H2', 'Acute myocardial infarction', 75, 'F', 12)
add('P1', 'Pneumonia', 5, 'F', 4)
add('A1', 'AMI', 65, 'M', 12)
add('U1', 'Pneumonia', None, '', 12)
suggestion = add('SUGGESTION', 'Diabetes mellitus', 65, 'F', 5, state='suggestion')
add('MISSING', '', 55, 'M', 6, state='missing')
add('STALE', 'Previous certificate cause', 65, 'F', 7, state='stale')
add('CANCELLED', 'Excluded cause', 65, 'F', 1, status='cancelled')
add('REJECTED', 'Excluded cause', 65, 'F', 1, status='rejected')
add('FUTURE', 'Future cause', 65, 'F', 12, death=today + timedelta(days=1))
add('PAST', 'Pneumonia', 25, 'M', 1, death=date(today.year - 1, 8, 1))
older = add('OLDER', 'Example historical condition', 65, 'F', 1, death=date(today.year - 2, 2, 14), status='slot_assigned')
if os.environ.get('GRAVETRAK_FORECAST_BROWSER_FIXTURE') != '1':
    add('EARLIEST', 'Example older condition', 65, 'F', 1, death=date(today.year - 11, 1, 2))
if os.environ.get('GRAVETRAK_FORECAST_BROWSER_FIXTURE') == '1':
    # Long history is opt-in, synthetic and confined to this disposable SQLite
    # fixture. It is never a demo seed or a source of production predictions.
    from api.offices.mayor.cause_forecasting import month_add
    start = month_add(today.replace(day=1), -135)
    for index in range(135):
        for occurrence in range(1 + index % 3):
            add(f'FORECAST-{index}-{occurrence}', 'Synthetic forecast test condition', 65, 'F', 1,
                death=month_add(start, index))
    from api.shared.demo_causes import DEMO_CAUSE_MARKER, DEMO_CAUSE_NOTE
    DeathCertificateReview.objects.filter(document__application__application_id__startswith='ANALYTICS-FORECAST-').update(
        scan_message=f'{DEMO_CAUSE_MARKER} {DEMO_CAUSE_NOTE}')
print(json.dumps({'ready': True, 'token': Token.objects.create(user=mayor).key, 'year': today.year,
    'as_of': today.isoformat(), 'suggestion_id': suggestion.pk, 'suggestion_version': str(suggestion.file_version),
    'older_id': older.pk, 'older_version': str(older.file_version)}), flush=True)
call_command('runserver', '127.0.0.1:8021', use_reloader=False, verbosity=0)
