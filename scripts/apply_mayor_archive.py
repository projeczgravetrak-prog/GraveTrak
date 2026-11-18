"""Back up local PostgreSQL and add Mayor archive metadata; preserve existing rows."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'backend'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gravetrak_backend.settings')
os.environ.update(BREVO_EMAIL_ENABLED='0', PHILSMS_ENABLED='0', UNISMS_ENABLED='0')
import django
django.setup()
from django.apps import apps
from django.conf import settings
from django.core.management import call_command
from django.db import connection, transaction
from api.models import MayorRecordArchive

config = settings.DATABASES['default']
if connection.vendor != 'postgresql' or config.get('HOST') not in ('localhost', '127.0.0.1', '::1'):
    raise SystemExit('Expected local PostgreSQL; no changes made.')
directory = root / 'data-backup/mayor-application-archive-20261109230849'
backup = directory / 'before-mayor-archive.dump'
if backup.exists():
    raise SystemExit('Backup already exists; review the previous migration result before repeating.')
executable = shutil.which('pg_dump')
if not executable:
    candidates = sorted(Path('C:/Program Files/PostgreSQL').glob('*/bin/pg_dump.exe'), reverse=True)
    executable = str(candidates[0]) if candidates else None
if not executable:
    raise SystemExit('pg_dump is required before migration.')
environment = os.environ.copy()
for name, key in [('PGHOST','HOST'),('PGPORT','PORT'),('PGUSER','USER'),('PGPASSWORD','PASSWORD'),('PGDATABASE','NAME')]:
    if config.get(key):
        environment[name] = str(config[key])
subprocess.run([executable, '--format=custom', '--file', str(backup)], env=environment, check=True, capture_output=True)
if backup.stat().st_size < 1000:
    raise SystemExit('Incomplete database backup; no migration applied.')
restore = Path(executable).with_name('pg_restore.exe' if os.name == 'nt' else 'pg_restore')
subprocess.run([str(restore), '--list', str(backup)], env=environment, check=True, capture_output=True)

def snapshot():
    result = {}
    for model in apps.get_models():
        # Django adds only the new model's content-type/permissions after migrate.
        if model._meta.label in ('api.MayorRecordArchive', 'contenttypes.ContentType', 'auth.Permission'):
            continue
        rows = list(model.objects.order_by('pk').values())
        encoded = json.dumps(rows, default=str, sort_keys=True).encode()
        result[model._meta.label] = {'count': len(rows), 'sha256': hashlib.sha256(encoded).hexdigest()}
    return result

with transaction.atomic():
    before = snapshot()
    call_command('migrate', 'api', '0045', interactive=False, verbosity=1)
    after = snapshot()
    if before != after:
        raise RuntimeError('Existing records changed. The migration was rolled back.')
    assert MayorRecordArchive.objects.count() == 0
report = {'migration': '0045 applied', 'existing_records_unchanged': True, 'snapshot': after,
          'backup': backup.name, 'backup_sha256': hashlib.sha256(backup.read_bytes()).hexdigest(),
          'archive_verified': True, 'existing_records_archived': 0, 'sms_sent': 0}
(directory / 'database-verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps({key:value for key,value in report.items() if key != 'snapshot'}))
