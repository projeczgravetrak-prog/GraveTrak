"""Rehearse and apply the reviewed 0040-0047 migrations to the existing Supabase.

Requires a verified private public-schema backup. Never creates/replaces a
Supabase project. Rehearsal uses a fresh, isolated local PostgreSQL cluster.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import traceback

ROOT = Path(__file__).resolve().parents[1]
PG = Path('C:/Program Files/PostgreSQL/17/bin')
PROJECT = 'enlxpsvbesltpquysgzv'
MIGRATIONS = [
    '0040_maintenance_reports', '0041_burialrecord_alter_burialplot_status_and_more',
    '0042_existing_occupancy_review', '0043_individual_niche_layout',
    '0044_office_audit_events', '0045_mayor_record_archive',
    '0046_burialrecord_deceased_gender', '0047_operationsreport_archive',
]
NEW_TABLES = {'api_maintenancereport', 'api_burialrecord', 'api_burialverificationevent',
              'api_nichelayoutevent', 'api_officeauditevent', 'api_mayorrecordarchive'}
TESTS = ['test_burial_records.py', 'test_burial_verification_guards.py', 'test_burial_sex_details.py',
         'test_maintenance_reports.py', 'test_niche_layouts.py', 'test_office_audit.py',
         'test_mayor_archive.py', 'test_operations_report_archive.py']


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def write(path, value):
    Path(path).write_text(json.dumps(value, indent=2, sort_keys=True, default=str) + '\n', encoding='utf-8')


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str, separators=(',', ':')).encode()).hexdigest()


def source_hashes():
    paths = [Path(__file__).resolve(), ROOT / 'backend/api/models.py', *sorted((ROOT / 'backend/api/migrations').glob('*.py'))]
    return {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}


def private_config():
    config = read(ROOT / '.tmp/supabase-demo/connection-private.json')
    if (config.get('user') != 'postgres.' + PROJECT or config.get('database') != 'postgres'
            or config.get('port') != 5432 or config.get('sslmode') != 'require'
            or not config.get('host', '').endswith('.pooler.supabase.com')):
        raise RuntimeError('Unexpected Supabase destination; refusing changes.')
    return config


def environment(config):
    env = {k:v for k,v in os.environ.items() if not k.startswith('PG')}
    env.update(DB_ENGINE='postgresql', DB_NAME=config['database'], DB_HOST=config['host'],
        DB_PORT=str(config['port']), DB_USER=config['user'], DB_PASSWORD=config['password'],
        DJANGO_SETTINGS_MODULE='gravetrak_backend.settings', DJANGO_DEBUG='1', RENDER='false',
        DJANGO_MEDIA_STORAGE='filesystem', BREVO_EMAIL_ENABLED='0', PHILSMS_ENABLED='0', UNISMS_ENABLED='0',
        DJANGO_SECRET_KEY='schema-rollout-process-only-not-a-login-signing-key',
        DJANGO_ALLOWED_HOSTS='testserver,localhost,127.0.0.1', PYTHONIOENCODING='utf-8')
    env.pop('RENDER_EXTERNAL_HOSTNAME', None)
    env.pop('DB_SSLMODE', None)
    if config.get('sslmode'):
        env['DB_SSLMODE'] = config['sslmode']
    env.update(PGHOST=config['host'], PGPORT=str(config['port']), PGDATABASE=config['database'],
        PGUSER=config['user'], PGPASSWORD=config['password'], PGCONNECT_TIMEOUT='15')
    if config.get('sslmode'):
        env['PGSSLMODE'] = config['sslmode']
    return env


def command(arguments, directory, name, env=None, cwd=ROOT):
    with (directory / (name + '-private.log')).open('w', encoding='utf-8') as log:
        result = subprocess.run([str(a) for a in arguments], cwd=cwd, env=env,
            stdout=log, stderr=subprocess.STDOUT, text=True)
    if result.returncode:
        raise RuntimeError(name + ' failed; see its private log.')


def verify_backup(directory):
    manifest = read(directory / 'backup-manifest.json')
    backup = directory / 'before-public.dump'
    if (manifest['project_ref'] != PROJECT or not manifest['archive_verified']
            or backup.stat().st_size < 1000
            or hashlib.sha256(backup.read_bytes()).hexdigest() != manifest['sha256']):
        raise RuntimeError('Backup verification failed.')
    return backup, manifest


def snapshot(connection):
    from psycopg import sql
    output = {}
    with connection.cursor() as cursor:
        cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
        tables = [r[0] for r in cursor.fetchall()]
        for table in tables:
            cursor.execute("SELECT a.attname FROM pg_index i JOIN pg_attribute a "
                "ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) "
                "WHERE i.indrelid=%s::regclass AND i.indisprimary ORDER BY a.attnum", ('public.' + table,))
            keys = [row[0] for row in cursor.fetchall()]
            if not keys:
                raise RuntimeError('Expected primary key on ' + table)
            cursor.execute(sql.SQL('SELECT * FROM public.{} ORDER BY {}').format(
                sql.Identifier(table), sql.SQL(',').join(map(sql.Identifier, keys))))
            columns = [col[0] for col in cursor.description]
            rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
            output[table] = {'columns': columns, 'keys': keys,
                'rows': {json.dumps([row[k] for k in keys], default=str): row for row in rows}}
    return output


def fingerprint(snapshot_data):
    return {table: {'count': len(data['rows']), 'sha256': digest(data['rows'])}
            for table, data in snapshot_data.items()}


def validate_changes(before, after):
    if set(after) - set(before) != NEW_TABLES or set(before) - set(after):
        raise RuntimeError('Unexpected table additions or removals.')
    changed = []
    additions = {}
    old_rows_after = {}
    for table, data in before.items():
        previous, current = data['rows'], after[table]['rows']
        if set(previous) - set(current):
            raise RuntimeError('Existing rows removed from ' + table)
        added = set(current) - set(previous)
        if added and table not in ('django_migrations', 'django_content_type', 'auth_permission'):
            raise RuntimeError('Unexpected rows inserted into ' + table)
        additions[table] = len(added)
        projection = {key: {col:current[key][col] for col in data['columns']} for key in previous}
        old_rows_after[table] = {'count':len(projection), 'sha256':digest(projection)}
        for key, row in previous.items():
            new = projection[key]
            differences = [col for col in data['columns'] if row[col] != new[col]]
            if not differences:
                continue
            if (table not in ('api_columbariumslot','api_grave','api_burialplot')
                    or differences != ['status'] or row['status'] != 'available' or new['status'] != 'reserved'):
                raise RuntimeError('Unexpected modification of an existing ' + table + ' row.')
            changed.append({'table':table, 'pk':key, 'from':'available', 'to':'reserved'})
    if additions['django_migrations'] != 8 or additions['django_content_type'] != 6 or additions['auth_permission'] != 24:
        raise RuntimeError('Unexpected migration or permission metadata additions.')
    for row in after['api_columbariumslot']['rows'].values():
        if row['slot_index'] != 1 or row['custom_layout'] is not False:
            raise RuntimeError('Unexpected niche layout initialization.')
    for row in after['api_operationsreport']['rows'].values():
        if any(row[col] is not None for col in ('archived_at','archived_by_id','restored_at','restored_by_id')) or row['archive_reason'] != '':
            raise RuntimeError('Unexpected report archiving.')
    new_content = {table: {'count':len(after[table]['rows']), 'sha256':digest({key:
        {col:value for col,value in row.items() if col not in ('created_at','updated_at')}
        for key,row in after[table]['rows'].items()})} for table in sorted(NEW_TABLES)}
    for table in NEW_TABLES - {'api_burialrecord'}:
        if new_content[table]['count']:
            raise RuntimeError('Unexpected initial records in ' + table)
    return {'existing_rows_after':old_rows_after, 'framework_rows_added':additions,
            'inventory_status_changes':changed, 'new_tables':new_content}


def smoke():
    from api.models import UserProfile
    from api.offices.cemetery.burial_records import BurialRecordViewSet
    from api.offices.cemetery.maintenance_reports import MaintenanceReportViewSet
    from api.offices.mayor.mayor_archive import MayorRecordArchiveViewSet
    from api.shared.operations_reports import OperationsReportViewSet
    from api.shared.office_audit import OfficeAuditLogsView
    from rest_framework.test import APIRequestFactory, force_authenticate
    factory = APIRequestFactory()
    results = {}
    for endpoint, role, view in [
        ('burial-records','mayor',BurialRecordViewSet.as_view({'get':'list'})),
        ('maintenance-requests','staff',MaintenanceReportViewSet.as_view({'get':'list'})),
        ('mayor-record-archives','mayor',MayorRecordArchiveViewSet.as_view({'get':'list'})),
        ('operations-reports','mayor',OperationsReportViewSet.as_view({'get':'list'})),
        ('office-audit-logs','mayor',OfficeAuditLogsView.as_view()),
    ]:
        profile = UserProfile.objects.select_related('user').filter(role=role).first()
        if profile is None:
            raise RuntimeError('No existing authorized profile for smoke check.')
        request = factory.get('/api/' + endpoint + '/')
        force_authenticate(request, user=profile.user)
        response = view(request)
        if response.status_code != 200:
            raise RuntimeError('Read-only API smoke failed: ' + endpoint)
        results[endpoint] = response.status_code
    return results


def worker(directory, live):
    from django.core.management import call_command
    from django.db import connection, transaction
    from django.db.migrations.executor import MigrationExecutor
    from psycopg import sql
    backup, manifest = verify_backup(directory)
    if live:
        rehearsal = read(directory / 'rehearsal-report.json')
        if (not rehearsal['passed'] or rehearsal['source_hashes'] != source_hashes()
                or rehearsal['backup_sha256'] != manifest['sha256']
                or not (directory/'regression-tests-passed.json').is_file()):
            raise RuntimeError('A matching successful rehearsal and regression run are required.')
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout='10s'")
            cursor.execute("SET LOCAL statement_timeout='120s'")
            # Supabase sets extra_float_digits=0; pg_dump uses full precision.
            # Match the archive so coordinate text rounding cannot look like edits.
            cursor.execute('SET LOCAL extra_float_digits=3')
            cursor.execute('SELECT pg_try_advisory_xact_lock(1735288151, 4740)')
            if not cursor.fetchone()[0]:
                raise RuntimeError('Another GraveTrak schema update is in progress.')
            cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
            tables = [row[0] for row in cursor.fetchall()]
            cursor.execute(sql.SQL('LOCK TABLE {} IN SHARE ROW EXCLUSIVE MODE').format(
                sql.SQL(',').join(sql.SQL('public.{}').format(sql.Identifier(t)) for t in tables)).as_string())
        before = snapshot(connection)
        baseline = fingerprint(before)
        if live and baseline != rehearsal['before']:
            raise RuntimeError('Live data changed since backup. Refresh backup and rehearsal before applying.')
        executor = MigrationExecutor(connection)
        targets = executor.loader.graph.leaf_nodes()
        plan = executor.migration_plan(targets)
        if [(migration.app_label,migration.name,backward) for migration,backward in plan] != [('api',name,False) for name in MIGRATIONS]:
            raise RuntimeError('Unexpected migration plan; refusing changes.')
        print(('Online' if live else 'Rehearsal') + ': applying exactly 8 forward migrations inside one transaction.', flush=True)
        with (directory / ('online-migrate-private.log' if live else 'rehearsal-migrate-private.log')).open('w', encoding='utf-8') as log:
            def progress(action, migration=None, fake=False):
                if action == 'apply_success':
                    # 0042 writes new FK-linked rows; flush deferred checks before
                    # 0046 alters that same table, retaining one outer transaction.
                    with connection.cursor() as cursor:
                        cursor.execute('SET CONSTRAINTS ALL IMMEDIATE')
                    log.write(migration.name + ' applied and constraints checked\n')
                    log.flush()
            executor.progress_callback = progress
            executor.migrate(targets)
            # No migration operations remain; create the standard Django content
            # types and permissions once, through its normal post_migrate hooks.
            call_command('migrate', interactive=False, verbosity=1, stdout=log, stderr=log)
        after = snapshot(connection)
        effects = validate_changes(before,after)
        if live and effects != rehearsal['effects']:
            raise RuntimeError('Live migration effects differ from rehearsal; rolling back.')
        smoke_results = smoke()
        if fingerprint(snapshot(connection)) != fingerprint(after):
            raise RuntimeError('Read-only smoke check changed records; rolling back.')
        with connection.cursor() as cursor:
            cursor.execute('SET CONSTRAINTS ALL IMMEDIATE')
        if MigrationExecutor(connection).migration_plan(targets):
            raise RuntimeError('Migrations remain pending.')
    report = {'passed':True, 'transaction_committed':True, 'project_ref':PROJECT if live else 'isolated-local-copy',
        'completed_at_utc':dt.datetime.now(dt.timezone.utc).isoformat(), 'source_hashes':source_hashes(),
        'backup_sha256':manifest['sha256'], 'before':baseline, 'effects':effects,
        'applied_migrations':MIGRATIONS, 'smoke_http_statuses':smoke_results,
        'public_tables_after':len(after), 'notifications_added':0, 'outbox_messages_added':0,
        'supabase_managed_schemas_changed':False}
    write(directory / ('online-result.json' if live else 'rehearsal-report.json'), report)
    print(json.dumps({key:report[key] for key in ('passed','transaction_committed','project_ref',
        'public_tables_after','smoke_http_statuses','notifications_added','outbox_messages_added')}), flush=True)


def django_worker(directory, live):
    config = private_config() if live else read(directory / 'local-connection-private.json')
    os.environ.clear()
    os.environ.update(environment_for_worker)
    os.environ.update(environment(config))
    sys.path.insert(0, str(ROOT/'backend'))
    import django
    django.setup()
    worker(directory,live)


def rehearse(directory):
    backup, manifest = verify_backup(directory)
    work = directory / ('local-rehearsal-' + secrets.token_hex(4))
    work.mkdir(exist_ok=False)
    secret = secrets.token_urlsafe(32)
    password_file = work/'init-password-private.txt'
    password_file.write_text(secret,encoding='ascii')
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0))
        port = listener.getsockname()[1]
    config = {'host':'127.0.0.1','port':port,'database':'gravetrak_schema_rehearsal',
              'user':'gravetrak_rollout','password':secret}
    write(directory/'local-connection-private.json',config)
    env = environment(config)
    started = False
    try:
        command([PG/'initdb.exe','-D',work/'data','-U',config['user'],'--auth=scram-sha-256',
                 '--pwfile='+str(password_file),'--no-locale','-E','UTF8'], directory,'local-init')
        password_file.unlink()
        command([PG/'pg_ctl.exe','-D',work/'data','-l',work/'postgres-private.log','-o',
                 f'-h 127.0.0.1 -p {port} -F','-w','start'],directory,'local-start')
        started = True
        import psycopg
        from psycopg import sql
        with psycopg.connect(host=config['host'],port=port,user=config['user'],password=secret,
                             dbname='postgres',autocommit=True) as local:
            local.execute(sql.SQL('CREATE DATABASE {} TEMPLATE template0').format(sql.Identifier(config['database'])))
        archive = (directory/'archive.list').read_text(encoding='utf-8-sig')
        selection = directory/'local-restore.list'
        selection.write_text('\n'.join(line for line in archive.splitlines()
            if ' SCHEMA - public ' not in line and ' COMMENT - SCHEMA public ' not in line)+'\n',encoding='utf-8')
        command([PG/'pg_restore.exe','--no-owner','--no-acl','--exit-on-error','--single-transaction',
                 '--use-list',selection,'--dbname',config['database'],backup],directory,'local-restore',env)
        print('Backup restored successfully into the isolated local cluster.',flush=True)
        command([sys.executable,__file__,'worker-rehearsal',directory],directory,'rehearsal-worker',env)
        report = read(directory/'rehearsal-report.json')
        print(json.dumps({'rehearsal':'passed','tables_after':report['public_tables_after'],
            'new_burial_review_records':report['effects']['new_tables']['api_burialrecord']['count'],
            'inventory_status_changes':len(report['effects']['inventory_status_changes']),
            'smoke_http_statuses':report['smoke_http_statuses']}),flush=True)
        env['GRAVETRAK_TEST_DB_ENGINE']='postgresql'
        print('Running regression tests against disposable test data in the local cluster.',flush=True)
        command([sys.executable,'-m','pytest','--ds=gravetrak_backend.pytest_settings','-q','--tb=short',
                 '--allow-hosts=127.0.0.1,localhost','--junitxml='+str(directory/'regression-junit.xml'),
                 *['api/tests/'+test for test in TESTS]],directory,'regression-tests',env,ROOT/'backend')
        write(directory/'regression-tests-passed.json',{'passed':True,'test_files':TESTS,'source_hashes':source_hashes()})
        print('Regression tests passed. Online database has not yet been changed.',flush=True)
    finally:
        if password_file.exists():
            password_file.unlink()
        if started:
            command([PG/'pg_ctl.exe','-D',work/'data','-m','fast','-w','stop'],directory,'local-stop')
            print('Isolated local PostgreSQL server stopped.',flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage',choices=['rehearse','worker-rehearsal','apply'])
    parser.add_argument('directory',type=Path)
    arguments = parser.parse_args()
    directory = arguments.directory.resolve()
    expected_root = (ROOT/'.tmp/supabase-schema-rollout').resolve()
    if not directory.is_relative_to(expected_root) or not directory.is_dir():
        raise SystemExit('Expected an existing private rollout directory inside this workspace.')
    environment_for_worker = dict(os.environ)
    try:
        if arguments.stage == 'rehearse':
            rehearse(directory)
        else:
            django_worker(directory,arguments.stage == 'apply')
    except Exception as error:
        (directory/(arguments.stage+'-error-private.log')).write_text(traceback.format_exc(),encoding='utf-8')
        print(f'{arguments.stage} failed ({type(error).__name__}); see private rollout logs. Do not assume a commit.',file=sys.stderr)
        raise SystemExit(1)
