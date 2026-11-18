"""Back up local PostgreSQL and add office audit storage without changing records."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gravetrak_backend.settings')
import django
django.setup()
from django.conf import settings
from django.core.management import call_command
from django.db import connection, transaction
from django.contrib.auth import get_user_model
from api.models import BurialApplication, BurialPlot, BurialRecord, CemeterySection, CemeteryPathway, ColumbariumSlot, Notification, EmailOutbox, SmsOutbox, OfficeAuditEvent

config = settings.DATABASES['default']
if connection.vendor != 'postgresql' or config.get('HOST') not in ('localhost', '127.0.0.1', '::1'):
    raise SystemExit('Expected local PostgreSQL; no changes made.')
settings.BREVO_EMAIL_ENABLED = False
settings.PHILSMS_ENABLED = False
settings.UNISMS_ENABLED = False
root = Path(__file__).resolve().parents[1]
directory = root / 'data-backup/office-audit-20261109205952'
directory.mkdir(parents=True, exist_ok=True)
backup = directory / 'before-office-audit.dump'
if backup.exists():
    raise SystemExit('Backup already exists; review the prior migration result before rerunning.')
executable = shutil.which('pg_dump')
if not executable:
    candidates = sorted(Path('C:/Program Files/PostgreSQL').glob('*/bin/pg_dump.exe'), reverse=True)
    executable = str(candidates[0]) if candidates else None
if not executable:
    raise SystemExit('pg_dump is required before applying the audit migration.')
environment = os.environ.copy()
for name, key in [('PGHOST', 'HOST'), ('PGPORT', 'PORT'), ('PGUSER', 'USER'), ('PGPASSWORD', 'PASSWORD'), ('PGDATABASE', 'NAME')]:
    if config.get(key):
        environment[name] = str(config[key])
subprocess.run([executable, '--format=custom', '--file', str(backup)], env=environment, check=True, capture_output=True)
if backup.stat().st_size < 1000:
    raise SystemExit('Database backup is incomplete; migration was not applied.')

def snapshot():
    result = {}
    for model in [get_user_model(), BurialApplication, BurialPlot, BurialRecord,
                  CemeterySection, CemeteryPathway, ColumbariumSlot, Notification, EmailOutbox, SmsOutbox]:
        rows = list(model.objects.order_by('pk').values())
        encoded = json.dumps(rows, default=str, sort_keys=True).encode()
        result[model._meta.label] = {'count': len(rows), 'sha256': hashlib.sha256(encoded).hexdigest()}
    return result

with transaction.atomic():
    before = snapshot()
    call_command('migrate', 'api', '0044', interactive=False, verbosity=1)
    after = snapshot()
    if before != after:
        raise RuntimeError('An existing record changed; the migration was rolled back.')
    assert OfficeAuditEvent.objects.count() == 0
report = {'migration': '0044 applied', 'backup': str(backup.relative_to(root)),
          'existing_records_unchanged': True, 'snapshot': after}
(directory / 'database-verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps({'migration': report['migration'], 'backup': report['backup'], 'existing_records_unchanged': True}))
