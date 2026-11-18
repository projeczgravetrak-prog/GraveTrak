"""Run pytest against a new, disposable PostgreSQL server, then stop that server."""
import argparse
from datetime import datetime
import importlib.metadata
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import uuid
from zoneinfo import ZoneInfo

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--pg-bin', type=Path, default=Path('C:/Program Files/PostgreSQL/17/bin'))
parser.add_argument('--report-dir', type=Path)
parser.add_argument('tests', nargs='*', help='Optional test file paths, relative to backend.')
arguments = parser.parse_args()
bin_dir = arguments.pg_bin.resolve()
if not all((bin_dir / name).is_file() for name in ('initdb.exe', 'pg_ctl.exe')):
    raise SystemExit('PostgreSQL tools not found. Pass --pg-bin with the local PostgreSQL bin folder.')
report = (arguments.report_dir or root / 'docs/testing' / datetime.now(
    ZoneInfo('Asia/Manila')).strftime('%Y-%m-%d-%H%M%S')).resolve()
if report.exists() and any(report.iterdir()):
    raise SystemExit('Report folder is not empty. Choose a new --report-dir to preserve previous results.')
report.mkdir(parents=True, exist_ok=True)
work = root / '.tmp' / ('pytest-postgres-' + uuid.uuid4().hex[:10])
work.mkdir()
password_file = work / 'password.txt'
password = secrets.token_urlsafe(32)
password_file.write_text(password, encoding='ascii')
with socket.socket() as listener:
    listener.bind(('127.0.0.1', 0))
    port = listener.getsockname()[1]
environment = dict(os.environ)
environment.update(
    GRAVETRAK_TEST_DB_ENGINE='postgresql', DB_ENGINE='postgresql',
    DB_NAME='postgres', DB_HOST='127.0.0.1', DB_PORT=str(port),
    DB_USER='gravetrak_pytest', DB_PASSWORD=password,
    COVERAGE_FILE=str(report / '.coverage'), PYTHONIOENCODING='utf-8',
)
started = False
result_code = 1
metadata = {
    'started_at': datetime.now(ZoneInfo('Asia/Manila')).isoformat(),
    'python': sys.version.split()[0],
    'database_engine': 'PostgreSQL',
    'database_server': 'disposable local PostgreSQL 17 instance',
    'test_database_prefix': 'test_gravetrak_pytest_',
    'packages': {package: importlib.metadata.version(package) for package in (
        'Django', 'djangorestframework', 'pytest', 'pytest-django',
        'pytest-cov', 'pytest-html', 'pytest-socket', 'psycopg',
    )},
}
try:
    subprocess.run([
        str(bin_dir / 'initdb.exe'), '-D', str(work / 'data'),
        '-U', 'gravetrak_pytest', '--auth=scram-sha-256',
        '--pwfile=' + str(password_file), '--no-locale', '-E', 'UTF8',
    ], check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    password_file.unlink()
    # On Windows a background postgres process can inherit a PIPE and prevent
    # communicate() from returning. Use a file for pg_ctl's own output instead.
    with (work / 'pg_ctl.log').open('w', encoding='utf-8') as control_output:
        subprocess.run([
            str(bin_dir / 'pg_ctl.exe'), '-D', str(work / 'data'),
            '-l', str(work / 'postgres.log'), '-o', f'-h 127.0.0.1 -p {port} -F',
            '-w', 'start',
        ], check=True, stdout=control_output, stderr=subprocess.STDOUT, text=True)
    started = True
    print('Disposable PostgreSQL server started; existing server is not used.', flush=True)
    command = [
        sys.executable, '-m', 'pytest', '--ds=gravetrak_backend.pytest_settings',
        '-v', '--tb=short', '--color=no', '--durations=10', '--cov',
        '--cov-report=term', '--cov-report=html:' + str(report / 'coverage'),
        '--cov-report=xml:' + str(report / 'coverage.xml'),
        '--html=' + str(report / 'pytest-report.html'), '--self-contained-html',
        '--junitxml=' + str(report / 'junit.xml'),
    ]
    command.extend(arguments.tests)
    with (report / 'pytest-output.txt').open('w', encoding='utf-8') as output:
        process = subprocess.Popen(
            command, cwd=root / 'backend', env=environment,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding='utf-8', errors='replace',
        )
        for line in process.stdout:
            output.write(line)
            output.flush()
            print(line, end='', flush=True)
        result_code = process.wait()
    metadata['pytest_exit_code'] = result_code
    if result_code == 0:
        print("Tests passed. Coverage 'Miss' counts code statements not executed by tests; "
              "'Missing' lists their line numbers. These are coverage gaps, not missing files.", flush=True)
except subprocess.CalledProcessError as error:
    print(error.stdout or str(error), flush=True)
    raise
finally:
    if password_file.exists():
        password_file.unlink()
    if started:
        stopped = subprocess.run([
            str(bin_dir / 'pg_ctl.exe'), '-D', str(work / 'data'),
            '-m', 'fast', '-w', 'stop',
        ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        metadata['temporary_server_stopped'] = stopped.returncode == 0
        print('Temporary PostgreSQL server stopped:', stopped.returncode == 0, flush=True)
    metadata['finished_at'] = datetime.now(ZoneInfo('Asia/Manila')).isoformat()
    (report / 'environment.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
    packages = sorted((dist.metadata['Name'], dist.version) for dist in importlib.metadata.distributions())
    (report / 'installed-packages.txt').write_text(
        '\n'.join(name + '==' + version for name, version in packages) + '\n', encoding='utf-8')
raise SystemExit(result_code)
