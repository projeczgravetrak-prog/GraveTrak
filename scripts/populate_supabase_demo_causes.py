"""Back up the configured shared demo DB, apply only existing 0048, fill blank causes.

Preview by default. Applying requires --apply --demo-only; use exclusively with
fictional records. No dates, certificate files, workflow statuses or users change.
"""
import argparse
from datetime import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]


def read_config():
    raw = (ROOT / '.tmp/supabase-demo/connection-private.json').read_bytes()
    config = json.loads(raw.decode('utf-16' if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'))
    if (config.get('database') != 'postgres' or config.get('port') != 5432
            or not config.get('host', '').endswith('.pooler.supabase.com')
            or not config.get('user', '').startswith('postgres.') or config.get('sslmode') != 'require'):
        raise RuntimeError('Unexpected shared-demo connection; no changes made.')
    return config


def snapshot(connection, columns):
    quote = connection.ops.quote_name
    output = {}
    with connection.cursor() as cursor:
        for table, names in columns.items():
            cursor.execute('SELECT ' + ','.join(map(quote, names)) + ' FROM ' + quote(table))
            rows = sorted(json.dumps(row, sort_keys=True, default=str) for row in cursor.fetchall())
            output[table] = {'count': len(rows), 'sha256': hashlib.sha256('\n'.join(rows).encode()).hexdigest()}
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--demo-only', action='store_true')
    parser.add_argument('--seed', type=int, default=20261122)
    args = parser.parse_args()
    if args.apply and not args.demo_only:
        raise RuntimeError('Applying requires --demo-only to confirm all target records are fictional.')
    config = read_config()
    sys.path.insert(0, str(ROOT / 'backend'))
    os.environ.update(DJANGO_SETTINGS_MODULE='gravetrak_backend.settings', DB_ENGINE='postgresql',
        DB_HOST=config['host'], DB_PORT=str(config['port']), DB_NAME=config['database'],
        DB_USER=config['user'], DB_PASSWORD=config['password'], DB_SSLMODE='require',
        DJANGO_DEBUG='1', DJANGO_MEDIA_STORAGE='filesystem', RENDER='false',
        BREVO_EMAIL_ENABLED='0', PHILSMS_ENABLED='0', UNISMS_ENABLED='0')
    import django
    django.setup()
    from django.core.management import call_command
    from django.db import connection, transaction
    from django.db.migrations.executor import MigrationExecutor

    executor = MigrationExecutor(connection)
    plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
    if any(m.app_label != 'api' or m.name != '0048_death_certificate_cause_review' or backwards for m, backwards in plan):
        raise RuntimeError('Unrelated migrations are pending. No changes made.')
    if not args.apply:
        if plan:
            print(json.dumps({'mode': 'preview', 'pending_migrations': [m.name for m, _ in plan],
                'next_action': 'Verified backup, additive existing migration, then synthetic fill of blank causes only.'}, indent=2))
        else:
            call_command('populate_demo_causes', seed=args.seed)
        return

    output = ROOT / '.tmp' / ('demo-causes-' + datetime.now(ZoneInfo('Asia/Manila')).strftime('%Y%m%d-%H%M%S'))
    output.mkdir(parents=True, exist_ok=False)
    pg = Path('C:/Program Files/PostgreSQL/17/bin')
    if not (pg / 'pg_dump.exe').is_file() or not (pg / 'pg_restore.exe').is_file():
        raise RuntimeError('PostgreSQL backup tools are required before making changes.')
    environment = {key: value for key, value in os.environ.items() if not key.startswith('PG')}
    environment.update(PGHOST=config['host'], PGPORT=str(config['port']), PGDATABASE=config['database'],
        PGUSER=config['user'], PGPASSWORD=config['password'], PGSSLMODE='require', PGCONNECT_TIMEOUT='15')
    backup = output / 'before-demo-causes.dump'
    for command, log_name in [
        ([str(pg / 'pg_dump.exe'), '--format=custom', '--schema=public', '--file', str(backup)], 'backup-private.log'),
        ([str(pg / 'pg_restore.exe'), '--list', str(backup)], 'backup-list-private.log'),
    ]:
        with (output / log_name).open('w', encoding='utf-8') as log:
            result = subprocess.run(command, env=environment, stdout=log, stderr=subprocess.STDOUT, text=True)
        if result.returncode:
            raise RuntimeError('Backup verification failed. No database changes made; inspect the private logs.')
    if backup.stat().st_size < 1000:
        raise RuntimeError('Backup was unexpectedly small. No database changes made.')

    ignored = {'django_migrations', 'django_content_type', 'auth_permission', 'api_deathcertificatereview'}
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '10s'")
            cursor.execute("SET LOCAL statement_timeout = '60s'")
            cursor.execute('LOCK TABLE api_burialapplication, api_burialdocument IN SHARE ROW EXCLUSIVE MODE')
            columns = {table: [column.name for column in connection.introspection.get_table_description(cursor, table)]
                for table in connection.introspection.table_names(cursor) if table not in ignored}
        before = snapshot(connection, columns)
        if plan:
            call_command('migrate', 'api', '0048_death_certificate_cause_review', interactive=False, verbosity=0)
        buffer = io.StringIO()
        call_command('populate_demo_causes', apply=True, demo_only=True, seed=args.seed, stdout=buffer)
        report = json.loads(buffer.getvalue())
        after = snapshot(connection, columns)
        if before != after:
            raise RuntimeError('An original application/document/other business row changed. Rolled back.')
    report.update(existing_business_rows_unchanged=True,
        applied_migrations=[m.name for m, _ in plan], backup=str(backup.relative_to(ROOT)),
        backup_sha256=hashlib.sha256(backup.read_bytes()).hexdigest(),
        completed_at=datetime.now(ZoneInfo('Asia/Manila')).isoformat())
    (output / 'verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Connection/provider messages can include credentials; keep stdout safe.
        print(f'Demo cause fill stopped ({type(error).__name__}). Inspect local configuration or private backup logs.', file=sys.stderr)
        raise SystemExit(1)
