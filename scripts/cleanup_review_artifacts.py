"""Plan or apply a narrowly scoped cleanup of inactive review browser profiles.

Only .tmp/<review>/chrome-* directories with Chrome profile markers and one
byte-identical staging ZIP are eligible. Application data, all databases,
backups, dependencies and credentials are excluded. Default is a dry run.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

from clean_development_storage import application_fingerprint, digest_stream, extended

ROOT = Path(__file__).resolve().parents[1]
TEMP = ROOT / '.tmp'
REPORT_DIR = TEMP / 'storage-cleanup-2026-11-28'
PLAN = REPORT_DIR / 'review-artifacts-plan.json'
RESULT = REPORT_DIR / 'review-artifacts-result.json'
STAGING_ZIP = TEMP / 'zipcheck-1127/GraveTrak_Defense_2026-11-27.zip'
KEPT_ZIP = ROOT / 'outputs/GraveTrak_Defense_2026-11-27.zip'
PROTECTED = {'supabase-demo', 'local-db-backups', 'render-handoff', 'burial-workflow-python',
             'cloud-storage-deps', 'render-check-packages', 'render-requirements'}


def sha_file(path):
    with open(extended(path), 'rb') as stream:
        return digest_stream(stream)


def file_manifest(folder):
    """Do not follow links or Windows junctions; reject them in a cleanup target."""
    rows = []
    def fail(error):
        raise error
    for current, dirs, files in os.walk(extended(folder), followlinks=False, onerror=fail):
        for name in [*dirs, *files]:
            item = Path(current) / name
            if item.is_symlink() or item.is_junction():
                raise RuntimeError('A link or junction requires separate review.')
        for name in sorted(files):
            item = Path(current) / name
            stat = item.stat()
            relative = str(item.relative_to(Path(extended(folder)))).replace('\\', '/')
            rows.append((relative, stat.st_size, stat.st_mtime_ns))
    rows.sort()
    digest = hashlib.sha256(json.dumps(rows, separators=(',', ':')).encode()).hexdigest()
    return {'files': len(rows), 'bytes': sum(row[1] for row in rows), 'inventory_sha256': digest}


def processes():
    command = ("$ErrorActionPreference='Stop'; $p=@(Get-CimInstance Win32_Process | "
               "Where-Object { $_.Name -match '^(chrome|msedge|postgres|python|node)(\\.exe)?$' } | "
               "Select-Object Name,CommandLine); ConvertTo-Json -InputObject $p -Compress")
    result = subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', command],
                            capture_output=True, text=True, check=True,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    return json.loads(result.stdout.lstrip('\ufeff'))


def validate(path, kind, running):
    # Resolve and check every ancestor immediately before any recursive removal.
    path = Path(path)
    resolved = path.resolve(strict=True)
    if not resolved.is_relative_to(TEMP.resolve()) or resolved in {ROOT, TEMP.resolve()}:
        raise RuntimeError('Cleanup target is outside its permitted temporary folder.')
    for ancestor in [path, *path.parents]:
        if ancestor.is_symlink() or ancestor.is_junction():
            raise RuntimeError('Cleanup target or ancestor is a link or junction.')
        if ancestor == ROOT:
            break
    relative = resolved.relative_to(ROOT).as_posix()
    parts = resolved.relative_to(TEMP.resolve()).parts
    if parts[0] in PROTECTED:
        raise RuntimeError('Protected temporary directory cannot be cleaned.')
    if kind == 'browser-profile':
        if not re.fullmatch(r'\.tmp/[^/]+/chrome-[A-Za-z0-9_-]+', relative):
            raise RuntimeError('Only directly nested review chrome-* profiles are eligible.')
        if not (resolved / 'Local State').is_file() or not (resolved / 'Default').is_dir():
            raise RuntimeError('Directory does not have the required Chrome profile markers.')
    elif kind == 'duplicate-staging-zip':
        if resolved != STAGING_ZIP.resolve() or sha_file(resolved) != sha_file(KEPT_ZIP):
            raise RuntimeError('The staging ZIP is not identical to the retained output ZIP.')
    else:
        raise RuntimeError('Unsupported cleanup target type.')
    normalized = str(resolved).replace('\\', '/').lower()
    for process in running:
        command = (process.get('CommandLine') or '').replace('\\', '/').lower()
        if normalized in command:
            raise RuntimeError('A running process references the cleanup target.')
        if process.get('Name', '').lower() == 'chrome.exe' and not command:
            raise RuntimeError('A Chrome process could not be inspected.')
        if re.search(r'(test_[^\s]*browser|browser_server\.py|browser-server\.py)', command):
            raise RuntimeError('A browser test is running; retry after it exits.')
    return resolved


def database_counts():
    import psycopg
    from psycopg import sql
    if os.environ.get('DB_HOST') not in {'localhost', '127.0.0.1', '::1'}:
        raise RuntimeError('The database verification requires the configured local database.')
    config = {name: os.environ['DB_' + key] for name, key in
              [('host', 'HOST'), ('port', 'PORT'), ('dbname', 'NAME'), ('user', 'USER'), ('password', 'PASSWORD')]}
    with psycopg.connect(**config, connect_timeout=10,
                         options='-c default_transaction_read_only=on -c statement_timeout=20000') as connection:
        connection.read_only = True
        with connection.cursor() as cursor:
            cursor.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
            cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
            tables = [row[0] for row in cursor.fetchall()]
            counts = {}
            for table in tables:
                cursor.execute(sql.SQL('SELECT COUNT(*) FROM public.{}').format(sql.Identifier(table)))
                counts[table] = cursor.fetchone()[0]
            return counts


def protected_snapshot():
    # application_fingerprint covers all uploaded files, backend/frontend source,
    # current settings and the private Supabase connection/storage configuration.
    backup_hash = hashlib.sha256()
    backup_files = 0
    for folder in (ROOT / 'data-backup', TEMP / 'local-db-backups'):
        if not folder.exists():
            continue
        for current, dirs, files in os.walk(extended(folder), followlinks=False):
            dirs.sort()
            for name in sorted(files):
                path = Path(current) / name
                backup_hash.update(str(path).encode())
                backup_hash.update(bytes.fromhex(sha_file(path)))
                backup_files += 1
    return {'application': application_fingerprint(),
            'backup_files': backup_files, 'backup_sha256': backup_hash.hexdigest(),
            'retained_zip_sha256': sha_file(KEPT_ZIP), 'database_rows': database_counts()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Apply the already saved, validated plan.')
    args = parser.parse_args()
    running = processes()
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    if not args.apply:
        targets, skipped = [], []
        for review in sorted(TEMP.iterdir()):
            if not review.is_dir() or review.name in PROTECTED or review.is_symlink() or review.is_junction():
                continue
            for candidate in sorted(review.glob('chrome-*')):
                try:
                    checked = validate(candidate, 'browser-profile', running)
                    targets.append({'path': checked.relative_to(ROOT).as_posix(),
                                    'kind': 'browser-profile', **file_manifest(checked)})
                except RuntimeError as error:
                    skipped.append({'path': candidate.relative_to(ROOT).as_posix(), 'reason': str(error)})
        if STAGING_ZIP.exists():
            checked = validate(STAGING_ZIP, 'duplicate-staging-zip', running)
            targets.append({'path': checked.relative_to(ROOT).as_posix(), 'kind': 'duplicate-staging-zip',
                            'files': 1, 'bytes': checked.stat().st_size, 'sha256': sha_file(checked)})
        report = {'created_utc': datetime.now(timezone.utc).isoformat(), 'applied': False,
                  'targets': targets, 'skipped': skipped,
                  'planned_bytes': sum(row['bytes'] for row in targets),
                  'planned_files': sum(row['files'] for row in targets),
                  'protected_before': protected_snapshot()}
        PLAN.write_text(json.dumps(report, indent=2))
        print(json.dumps({'plan': str(PLAN.relative_to(ROOT)), 'targets': len(targets),
                          'skipped': len(skipped), 'planned_bytes': report['planned_bytes'],
                          'planned_files': report['planned_files'], 'protected_fingerprints_saved': True}))
        return
    report = json.loads(PLAN.read_text())
    if RESULT.exists():
        raise RuntimeError('This plan already has an execution result. Create a fresh plan.')
    if protected_snapshot() != report['protected_before']:
        raise RuntimeError('Protected files or database counts changed since planning; create a fresh plan.')
    checked_targets = []
    for target in report['targets']:
        checked = validate(ROOT / target['path'], target['kind'], running)
        if target['kind'] == 'browser-profile':
            if file_manifest(checked) != {key: target[key] for key in ('files', 'bytes', 'inventory_sha256')}:
                raise RuntimeError('A profile changed since planning; create a fresh plan.')
        elif sha_file(checked) != target['sha256']:
            raise RuntimeError('The staging ZIP changed since planning.')
        checked_targets.append((checked, target))
    report.update(started_utc=datetime.now(timezone.utc).isoformat(), removed=[], applied=True)
    RESULT.write_text(json.dumps(report, indent=2))
    for checked, target in checked_targets:
        validate(checked, target['kind'], processes())
        if target['kind'] == 'browser-profile':
            shutil.rmtree(extended(checked))
        else:
            checked.unlink()
        report['removed'].append(target)
        RESULT.write_text(json.dumps(report, indent=2))
    report['protected_after'] = protected_snapshot()
    report['protected_unchanged'] = report['protected_after'] == report['protected_before']
    report['removed_bytes'] = sum(row['bytes'] for row in report['removed'])
    report['completed_utc'] = datetime.now(timezone.utc).isoformat()
    RESULT.write_text(json.dumps(report, indent=2))
    print(json.dumps({'result': str(RESULT.relative_to(ROOT)), 'removed_targets': len(report['removed']),
                      'removed_bytes': report['removed_bytes'], 'protected_unchanged': report['protected_unchanged']}))
    if not report['protected_unchanged']:
        raise RuntimeError('Protected data changed during cleanup; inspect the saved verification report.')


if __name__ == '__main__':
    main()
