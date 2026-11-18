"""Audit or remove disposable browser profiles and duplicate generated ZIP exports.

Does not modify application source, credentials, uploads, databases, or runtimes.
Uses extended Windows paths so old Chrome extension files beyond MAX_PATH are handled.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TEMP = ROOT / '.tmp'
SHARE_ZIP = ROOT / 'GraveTrak-Groupmates-20261109.zip'
REPORT = TEMP / 'storage-cleanup-20261109.json'


def extended(path):
    value = str(path)
    if os.name == 'nt' and not value.startswith('\\\\?\\'):
        return '\\\\?\\' + value
    return value


def ordinary(path):
    return path[4:] if path.startswith('\\\\?\\') else path


def inventory(folder):
    count = size = 0
    errors = []
    def onerror(error):
        errors.append(type(error).__name__)
    for current, dirs, files in os.walk(extended(folder), onerror=onerror, followlinks=False):
        dirs[:] = [name for name in dirs if not os.path.islink(os.path.join(current, name))
                   and not os.path.isjunction(os.path.join(current, name))]
        for name in files:
            path = os.path.join(current, name)
            if os.path.islink(path):
                continue
            count += 1
            size += os.stat(path).st_size
    if errors:
        raise RuntimeError('Inventory could not read all files: ' + ', '.join(sorted(set(errors))))
    return dict(files=count, bytes=size)


def browser_profiles():
    found = []
    protected = {'burial-workflow-python', 'cloud-storage-deps', 'render-check-packages',
                 'render-requirements', 'supabase-demo', 'local-db-backups', 'render-handoff',
                 'github-push-20261030T224118'}
    for current, dirs, files in os.walk(extended(TEMP), followlinks=False):
        folder = Path(ordinary(current))
        if folder == TEMP:
            dirs[:] = [d for d in dirs if d not in protected]
        if 'Local State' in files and 'Default' in dirs:
            found.append(folder)
            dirs[:] = []
            continue
        for name in list(dirs):
            child = folder / name
            if name.startswith('chrome-'):
                found.append(child)
                dirs.remove(name)
    return found


def digest_stream(stream):
    result = hashlib.sha256()
    while block := stream.read(1024 * 1024):
        result.update(block)
    return result.hexdigest()


def application_fingerprint():
    """Confirm that source, existing configuration and actual uploads remain identical."""
    result = hashlib.sha256()
    count = 0
    excluded = {'node_modules', 'venv', '__pycache__', '.tmp', 'dist', 'staticfiles'}
    for base in (ROOT / 'backend', ROOT / 'frontend', TEMP / 'supabase-demo'):
        for current, dirs, files in os.walk(extended(base), followlinks=False):
            dirs[:] = sorted(name for name in dirs if name not in excluded)
            for name in sorted(files):
                # The handoff preservation step adds this template if absent.
                if name == '.env.email.example':
                    continue
                path = Path(ordinary(os.path.join(current, name)))
                result.update(path.relative_to(ROOT).as_posix().encode('utf-8'))
                with open(extended(path), 'rb') as source:
                    result.update(bytes.fromhex(digest_stream(source)))
                count += 1
    return dict(files=count, sha256=result.hexdigest())


def preserve_handoff_files():
    """Retain the already verified backup/setup so manual ZIPs carry PostgreSQL data."""
    if not SHARE_ZIP.is_file():
        return
    selected = ['START_HERE.md', 'SETUP-WINDOWS.ps1', 'START-BACKEND.ps1', 'START-FRONTEND.ps1',
                'PACKAGE_MANIFEST.json', 'VERIFICATION_REPORT.json',
                'team-tools/groupmate_database.py', 'data-backup/database.dump', 'data-backup/restore.list',
                'backend/.env.email.example']
    with zipfile.ZipFile(extended(SHARE_ZIP)) as archive:
        for relative in selected:
            data = archive.read('GraveTrak-Groupmates/' + relative)
            destination = ROOT / relative
            if destination.exists() and destination.read_bytes() != data:
                raise RuntimeError('Existing handoff file differs; preservation refused: ' + relative)
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(data)


def duplicate_media_exports():
    """Delete old media ZIPs only when each entry still exists byte-for-byte in media/."""
    packages = TEMP / 'render-handoff'
    candidates = []
    if not packages.is_dir():
        return candidates
    for folder in packages.iterdir():
        private = folder / 'PRIVATE-data-do-not-upload-to-git'
        media_zip = private / 'media-private.zip'
        if media_zip.is_file():
            with zipfile.ZipFile(extended(media_zip)) as archive:
                for member in archive.infolist():
                    if member.is_dir():
                        continue
                    local = (ROOT / 'backend/media' / member.filename).resolve()
                    if not local.is_relative_to(ROOT / 'backend/media') or not local.is_file():
                        raise RuntimeError('An old media export is not fully duplicated locally; it was retained.')
                    with archive.open(member) as old, open(extended(local), 'rb') as current:
                        if digest_stream(old) != digest_stream(current):
                            raise RuntimeError('An old media export contains changed files; it was retained.')
            candidates.append(media_zip)
        candidates.extend(folder.glob('source-code.zip'))
    return candidates


def validate_target(path):
    resolved = path.resolve(strict=True)
    allowed = (resolved.is_relative_to(TEMP)
               or resolved == ROOT / 'frontend/.tmp'
               or resolved in (SHARE_ZIP, ROOT / (SHARE_ZIP.name + '.sha256')))
    if not allowed or resolved in (ROOT, TEMP) or path.is_symlink() or path.is_junction():
        raise RuntimeError('Unsafe cleanup target rejected: ' + str(path))
    protected = [ROOT / 'backend', ROOT / 'frontend/node_modules',
                 TEMP / 'supabase-demo', TEMP / 'local-db-backups', TEMP / 'burial-workflow-python',
                 TEMP / 'cloud-storage-deps', TEMP / 'render-check-packages', TEMP / 'render-requirements']
    if any(resolved == p or resolved.is_relative_to(p) for p in protected):
        raise RuntimeError('Protected data or dependency directory rejected.')
    return resolved


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    print('Measuring all project files, including protected dependency folders...', flush=True)
    before = inventory(ROOT)
    profiles = browser_profiles()
    targets = list(profiles)
    frontend_temp = ROOT / 'frontend/.tmp'
    if frontend_temp.is_dir():
        targets.append(frontend_temp)
    print('Checking that historical media ZIPs duplicate existing uploaded files...', flush=True)
    targets.extend(duplicate_media_exports())
    if SHARE_ZIP.is_file():
        targets.append(SHARE_ZIP)
        if (ROOT / (SHARE_ZIP.name + '.sha256')).is_file():
            targets.append(ROOT / (SHARE_ZIP.name + '.sha256'))
    targets = [validate_target(p) for p in targets]
    plan = []
    for target in targets:
        size = inventory(target) if target.is_dir() else dict(files=1, bytes=target.stat().st_size)
        plan.append(dict(path=target.relative_to(ROOT).as_posix(), **size))
    report = dict(created_utc=datetime.now(timezone.utc).isoformat(), before=before,
                  browser_profiles=len(profiles), planned_removed_bytes=sum(p['bytes'] for p in plan),
                  planned_removed_files=sum(p['files'] for p in plan), targets=plan, applied=False)
    REPORT.write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({key: value for key, value in report.items() if key != 'targets'}, indent=2), flush=True)
    if not args.apply:
        return
    protected_before = application_fingerprint()
    preserve_handoff_files()
    print('Removing verified disposable artifacts...', flush=True)
    for target in targets:
        checked = validate_target(target)
        if checked.is_dir():
            shutil.rmtree(extended(checked))
        else:
            os.unlink(extended(checked))
    if application_fingerprint() != protected_before:
        raise RuntimeError('Application files changed during cleanup; review before continuing.')
    report.update(applied=True, after=inventory(ROOT))
    report['source_configuration_and_uploads_unchanged'] = True
    report['removed_bytes_net'] = before['bytes'] - report['after']['bytes']
    report['removed_files_net'] = before['files'] - report['after']['files']
    REPORT.write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({key: value for key, value in report.items() if key != 'targets'}, indent=2), flush=True)


if __name__ == '__main__':
    main()
