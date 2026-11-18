"""Disposable browser fixture; does not open the working database or send messages."""
import json
import os
from pathlib import Path
import tempfile
from datetime import timedelta
os.environ['DJANGO_SETTINGS_MODULE'] = 'gravetrak_backend.settings'
os.environ['DB_ENGINE'] = 'sqlite'
from django.conf import settings
root = Path(__file__).resolve().parents[1]
out = root / '.tmp/burial-browser-review'
out.mkdir(parents=True, exist_ok=True)
settings.DATABASES['default']['NAME'] = Path(tempfile.mkdtemp(dir=out)) / 'fixture.sqlite3'
settings.BREVO_EMAIL_ENABLED = False
settings.PHILSMS_ENABLED = False
settings.ALLOWED_HOSTS = ['127.0.0.1', 'localhost']
import django
django.setup()
from django.core.management import call_command
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.authtoken.models import Token
from api.models import UserProfile, BurialApplication, ColumbariumSlot, BurialRecord
call_command('migrate', verbosity=0, interactive=False)
staff = get_user_model().objects.create_user('burial-review@example.test', first_name='Cemetery', last_name='Reviewer')
UserProfile.objects.create(user=staff, role='staff')
mayor = get_user_model().objects.create_user('mayor-review@example.test', first_name='Office', last_name='Reviewer')
UserProfile.objects.create(user=mayor, role='mayor')
owner = get_user_model().objects.create_user('burial-owner@example.test', email='burial-owner@example.test')
UserProfile.objects.create(user=owner)
day = timezone.localdate() - timedelta(days=2)
app = BurialApplication.objects.create(application_id='BROWSER-001', deceased_name='Fictional Burial Record',
    deceased_date_of_death=day-timedelta(days=3), applicant_name='Fictional Applicant', submitted_by=owner,
    status='slot_assigned', approved_at=timezone.now(), burial_location='Old Cemetery: Review Section [REVIEW-1]')
slot = ColumbariumSlot.objects.create(id='REVIEW-1', section='Section A', floor=1, col=9901,
    status='reserved', name='Fictional Burial Record', cemetery_map='old')
BurialRecord.objects.create(niche=slot, application=app, verification='reserved')
legacy = ColumbariumSlot.objects.create(id='REVIEW-2', section='Section A', floor=1, col=9902,
    status='occupied', name='Fictional Historical Occupant', cemetery_map='old')
BurialRecord.objects.create(niche=legacy, is_legacy=True)
print(json.dumps({'ready': True, 'token': Token.objects.create(user=staff).key,
                 'mayor_token': Token.objects.create(user=mayor).key, 'actual_date': day.isoformat()}), flush=True)
call_command('runserver', '127.0.0.1:8018', use_reloader=False, verbosity=0)
