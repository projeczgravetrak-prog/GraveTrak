"""Restore this handoff into a NEW local PostgreSQL database and run locally."""
import argparse
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / '.groupmate-settings.json'


def pg_tools(requested=None):
    if requested:
        folder = Path(requested)
    elif shutil.which('pg_restore'):
        folder = Path(shutil.which('pg_restore')).parent
    else:
        candidates = list(Path('C:/Program Files/PostgreSQL').glob('*/bin/pg_restore.exe'))
        candidates.sort(key=lambda p: tuple(int(n) for n in re.findall(r'\d+', p.parent.parent.name)), reverse=True)
        if not candidates:
            raise RuntimeError('Install PostgreSQL 17 or newer, including command line tools.')
        folder = candidates[0].parent
    tool = folder / ('pg_restore.exe' if os.name == 'nt' else 'pg_restore')
    if not tool.is_file():
        raise RuntimeError('pg_restore was not found in the selected PostgreSQL bin folder.')
    return tool


def password():
    if 'GRAVETRAK_LOCAL_DB_PASSWORD' in os.environ:
        return os.environ['GRAVETRAK_LOCAL_DB_PASSWORD']
    return getpass.getpass('Your LOCAL PostgreSQL password: ')


def local_environment(config, secret, notifications=False):
    env = dict(os.environ)
    for key in ('RENDER', 'RENDER_EXTERNAL_HOSTNAME', 'DB_SSLMODE', 'DJANGO_MEDIA_ROOT',
                'DJANGO_SETTINGS_MODULE', 'DATABASE_URL', 'PGOPTIONS'):
        env.pop(key, None)
    env.update(DB_ENGINE='postgresql', DB_HOST='127.0.0.1', DB_PORT=str(config['port']),
               DB_NAME=config['database'], DB_USER=config['user'], DB_PASSWORD=secret,
               DJANGO_DEBUG='1', DJANGO_ALLOWED_HOSTS='127.0.0.1,localhost,testserver',
               DJANGO_MEDIA_STORAGE='filesystem',
               CORS_ALLOWED_ORIGINS='http://127.0.0.1:5173,http://localhost:5173',
               CSRF_TRUSTED_ORIGINS='http://127.0.0.1:5173,http://localhost:5173')
    if not notifications:
        env.update(BREVO_EMAIL_ENABLED='0', UNISMS_ENABLED='0', PHILSMS_ENABLED='0')
    return env


def restore_database(config, secret, executable):
    import psycopg
    from psycopg import sql
    if not re.fullmatch(r'gravetrak_groupmates[a-z0-9_]*', config['database']):
        raise RuntimeError('Use a NEW database name starting with gravetrak_groupmates.')
    manifest = json.loads((ROOT / 'PACKAGE_MANIFEST.json').read_text(encoding='utf-8'))
    dump = ROOT / 'data-backup/database.dump'
    if hashlib.sha256(dump.read_bytes()).hexdigest() != manifest['database_sha256']:
        raise RuntimeError('Database backup checksum mismatch. Extract the original ZIP again.')
    connection = psycopg.connect(host='127.0.0.1', port=config['port'], dbname='postgres',
                                user=config['user'], password=secret, connect_timeout=10,
                                autocommit=True)
    with connection, connection.cursor() as cursor:
        cursor.execute("SELECT current_setting('server_version_num')::int")
        if cursor.fetchone()[0] < manifest['postgres_major'] * 10000:
            raise RuntimeError('Your PostgreSQL server must be version 17 or newer.')
        cursor.execute('SELECT 1 FROM pg_database WHERE datname = %s', (config['database'],))
        if cursor.fetchone():
            raise RuntimeError('Database already exists; nothing was overwritten. To start it, use START-BACKEND.ps1. For a new restore, choose another database name with -DatabaseName.')
        cursor.execute(sql.SQL('CREATE DATABASE {} TEMPLATE template0').format(sql.Identifier(config['database'])))
    env = dict(os.environ, PGHOST='127.0.0.1', PGPORT=str(config['port']),
               PGUSER=config['user'], PGPASSWORD=secret, PGDATABASE=config['database'],
               PGCONNECT_TIMEOUT='10')
    for key in ('PGOPTIONS', 'PGSERVICE', 'PGSSLMODE'):
        env.pop(key, None)
    result = subprocess.run([str(executable), '--no-owner', '--no-acl', '--exit-on-error',
                             '--single-transaction', '--use-list', str(ROOT / 'data-backup/restore.list'),
                             '--dbname', config['database'], str(dump)], env=env,
                            capture_output=True, text=True)
    if result.returncode:
        (ROOT / 'restore-error.local.log').write_text(result.stderr, encoding='utf-8')
        raise RuntimeError('Restore failed. See restore-error.local.log. The new database was retained for inspection; choose a different name for retry.')


def run_checks(config, secret):
    import psycopg
    from psycopg import sql
    expected = json.loads((ROOT / 'PACKAGE_MANIFEST.json').read_text(encoding='utf-8'))['table_counts']
    with psycopg.connect(host='127.0.0.1', port=config['port'], dbname=config['database'],
                          user=config['user'], password=secret, connect_timeout=10) as connection:
        connection.read_only = True
        with connection.cursor() as cursor:
            for table, count in expected.items():
                cursor.execute(sql.SQL('SELECT COUNT(*) FROM public.{}').format(sql.Identifier(table)))
                if cursor.fetchone()[0] != count:
                    raise RuntimeError('Restored table counts do not match the backup.')
    env = local_environment(config, secret)
    for args in (['check'], ['migrate', '--check']):
        subprocess.run(management_command(*args),
                       cwd=ROOT / 'backend', env=env, check=True)


def management_command(*args):
    # Explicitly select this extracted backend, including with isolated runtimes.
    bootstrap = ('import runpy,sys; from pathlib import Path; '
                 'manage=Path(sys.argv[1]); sys.path.insert(0,str(manage.parent)); '
                 'sys.argv=sys.argv[1:]; runpy.run_path(str(manage),run_name="__main__")')
    return [sys.executable, '-c', bootstrap, str(ROOT / 'backend/manage.py'), *args]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('restore', 'start'))
    parser.add_argument('--database', default='gravetrak_groupmates_20261109')
    parser.add_argument('--user', default='postgres')
    parser.add_argument('--port', type=int, default=5432)
    parser.add_argument('--pg-bin')
    parser.add_argument('--enable-notifications', action='store_true')
    args = parser.parse_args()
    if args.action == 'restore':
        config = dict(database=args.database, user=args.user, port=args.port)
        executable = pg_tools(args.pg_bin)
        secret = password()
        restore_database(config, secret, executable)
        CONFIG.write_text(json.dumps(config, indent=2), encoding='utf-8')
        run_checks(config, secret)
        print('Existing records restored and verified. Start with START-BACKEND.ps1 and START-FRONTEND.ps1.')
    else:
        if not CONFIG.is_file():
            raise RuntimeError('Run SETUP-WINDOWS.ps1 first.')
        config = json.loads(CONFIG.read_text(encoding='utf-8'))
        secret = password()
        env = local_environment(config, secret, args.enable_notifications)
        # Apply pending schema/sequence repairs before serving requests. This
        # is safe on an already-current database and prevents restored local
        # PostgreSQL sequences from causing duplicate primary-key 500 errors.
        subprocess.run(management_command('migrate', '--noinput'),
                       cwd=ROOT / 'backend', env=env, check=True)
        subprocess.run(management_command('runserver', '127.0.0.1:8000'),
                       cwd=ROOT / 'backend', env=env, check=True)


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
