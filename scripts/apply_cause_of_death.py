"""Back up local PostgreSQL, apply additive certificate fields, and verify original rows."""
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

root = Path(__file__).resolve().parents[1]
os.environ['DJANGO_SETTINGS_MODULE'] = 'gravetrak_backend.settings'
os.environ.update(BREVO_EMAIL_ENABLED='0', PHILSMS_ENABLED='0', UNISMS_ENABLED='0')
import django
django.setup()
from django.conf import settings
from django.core.management import call_command
from django.db import connection, transaction
from django.db.migrations.executor import MigrationExecutor
from api.models import DeathCertificateReview

config = settings.DATABASES['default']
if connection.vendor != 'postgresql' or config.get('HOST') not in ('localhost', '127.0.0.1', '::1'):
    raise SystemExit('Expected the configured local PostgreSQL database. No changes made.')
target = ('api', '0048_death_certificate_cause_review')
executor = MigrationExecutor(connection)
plan = executor.migration_plan([target])
if not plan:
    print('Cause-of-death migration is already applied. No changes made.')
    raise SystemExit(0)
if any(migration.name not in ('0047_operationsreport_archive', target[1]) or backwards for migration, backwards in plan):
    raise SystemExit('Other migrations are pending. Review them separately before applying this feature.')
output = root / '.tmp' / ('cause-of-death-rollout-' + datetime.now().strftime('%Y%m%d-%H%M%S'))
output.mkdir(parents=True, exist_ok=False)
executable = shutil.which('pg_dump')
if not executable:
    candidates = sorted(Path('C:/Program Files/PostgreSQL').glob('*/bin/pg_dump.exe'), reverse=True)
    executable = str(candidates[0]) if candidates else None
if not executable:
    raise SystemExit('pg_dump is required before the migration. No changes made.')
environment = os.environ.copy()
for name, key in [('PGHOST', 'HOST'), ('PGPORT', 'PORT'), ('PGUSER', 'USER'), ('PGPASSWORD', 'PASSWORD'), ('PGDATABASE', 'NAME')]:
    if config.get(key):
        environment[name] = str(config[key])
environment['PGCONNECT_TIMEOUT'] = '10'
backup = output / 'before-cause-of-death.dump'
subprocess.run([executable, '--format=custom', '--file', str(backup)], env=environment, check=True, capture_output=True)
if backup.stat().st_size < 1000:
    raise SystemExit('Incomplete database backup. No migration applied.')
restore = Path(executable).with_name('pg_restore.exe' if os.name == 'nt' else 'pg_restore')
subprocess.run([str(restore), '--list', str(backup)], env=environment, check=True, capture_output=True)

# Compare the original columns of every business table, so added columns are
# allowed while changes to existing records fail and roll the transaction back.
columns = {}
with connection.cursor() as cursor:
    for table in connection.introspection.table_names(cursor):
        if table in ('django_migrations', 'django_content_type', 'auth_permission'):
            continue
        columns[table] = [column.name for column in connection.introspection.get_table_description(cursor, table)]


def snapshot():
    result = {}
    quote = connection.ops.quote_name
    with connection.cursor() as cursor:
        for table, names in columns.items():
            # JSON columns do not have a default SQL sort operator. Sort the
            # serialized rows in Python instead of relying on row ordering.
            cursor.execute('SELECT ' + ', '.join(map(quote, names)) + ' FROM ' + quote(table))
            rows = sorted(json.dumps(row, default=str, sort_keys=True) for row in cursor.fetchall())
            result[table] = {'count': len(rows), 'sha256': hashlib.sha256('\n'.join(rows).encode()).hexdigest()}
    return result


with transaction.atomic():
    before = snapshot()
    call_command('migrate', 'api', target[1], interactive=False, verbosity=1)
    after = snapshot()
    if before != after:
        raise RuntimeError('Existing records changed. Migration was rolled back.')
    assert DeathCertificateReview.objects.count() == 0
report = {'migration': target[1], 'existing_records_unchanged': True, 'before': before, 'after': after,
          'backup': backup.name, 'backup_sha256': hashlib.sha256(backup.read_bytes()).hexdigest(),
          'cause_records_created': 0, 'notifications_sent': 0}
(output / 'verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps({key: value for key, value in report.items() if key not in ('before', 'after')}))
