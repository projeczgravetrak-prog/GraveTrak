"""Preview/apply/restore selected text casing on local PostgreSQL with backups.

No schema changes, model save hooks, notifications, updated_at changes or deletes.
Preview is the default; --apply requires its unchanged preview and a full DB dump.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gravetrak_backend.settings')
os.environ.update(BREVO_EMAIL_ENABLED='0', PHILSMS_ENABLED='0', UNISMS_ENABLED='0')

import django
django.setup()
from django.apps import apps
from django.conf import settings
from django.db import connection, transaction
from api.shared.title_case import MODEL_TITLE_CASE_FIELDS, title_case
config = settings.DATABASES['default']


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str, ensure_ascii=False).encode()).hexdigest()


def protected_snapshot(changes=None, desired_key=None):
    result = {}
    planned = {(item['model'], str(item['pk'])): item[desired_key] for item in (changes or [])}
    for model in apps.get_models():
        rows = list(model.objects.order_by('pk').values())
        for row in rows:
            row.update(planned.get((model._meta.label, str(row[model._meta.pk.attname])), {}))
        result[model._meta.label] = {'count': len(rows), 'sha256': digest(rows)}
    return result


def preview():
    changes = []
    counts = {}
    for label, fields in MODEL_TITLE_CASE_FIELDS.items():
        model = apps.get_model(label)
        for item in model.objects.order_by('pk').values('pk', *fields):
            before, after = {}, {}
            for field, kind in fields.items():
                original = item[field]
                converted = title_case(original, kind)
                if converted != original:
                    if not isinstance(converted, str) or converted.casefold() != original.casefold():
                        raise RuntimeError(f'Non-casing change refused: {label}.{field}')
                    max_length = model._meta.get_field(field).max_length
                    if max_length and len(converted) > max_length:
                        raise RuntimeError(f'Field length exceeded: {label}.{field}')
                    before[field], after[field] = original, converted
                    key = f'{label}.{field}'
                    counts[key] = counts.get(key, 0) + 1
            if before:
                changes.append({'model': label, 'pk': item['pk'], 'before': before, 'after': after})
    policy = (ROOT / 'backend/api/shared/title_case.py').read_bytes()
    return {'version': 1, 'policy_sha256': hashlib.sha256(policy).hexdigest(),
            'database': config['NAME'], 'records': len(changes), 'fields': counts, 'changes': changes}


def dump_database(directory):
    backup = directory / 'before-title-case.dump'
    if backup.exists():
        raise RuntimeError('Database backup already exists. Review the previous run before repeating apply.')
    executable = shutil.which('pg_dump')
    if not executable:
        candidates = sorted(Path('C:/Program Files/PostgreSQL').glob('*/bin/pg_dump.exe'), reverse=True)
        executable = str(candidates[0]) if candidates else None
    if not executable:
        raise RuntimeError('pg_dump is required before any data changes.')
    environment = os.environ.copy()
    for name, key in [('PGHOST', 'HOST'), ('PGPORT', 'PORT'), ('PGUSER', 'USER'), ('PGPASSWORD', 'PASSWORD'), ('PGDATABASE', 'NAME')]:
        if config.get(key):
            environment[name] = str(config[key])
    subprocess.run([executable, '--format=custom', '--file', str(backup)], env=environment, check=True, capture_output=True)
    if backup.stat().st_size < 1000:
        raise RuntimeError('Database backup is incomplete. No data changes applied.')
    restore_executable = Path(executable).with_name('pg_restore.exe' if os.name == 'nt' else 'pg_restore')
    subprocess.run([str(restore_executable), '--list', str(backup)], env=environment, check=True, capture_output=True)
    return {'file': backup.name, 'bytes': backup.stat().st_size,
            'sha256': hashlib.sha256(backup.read_bytes()).hexdigest(), 'archive_verified': True}


def apply_plan(plan, restore=False):
    expected_key, desired_key = ('after', 'before') if restore else ('before', 'after')
    with transaction.atomic():
        expected_snapshot = protected_snapshot(plan['changes'], desired_key)
        locked = []
        for change in plan['changes']:
            label = change['model']
            allowed = MODEL_TITLE_CASE_FIELDS.get(label)
            if not allowed or not set(change['before']).issubset(allowed) or set(change['before']) != set(change['after']):
                raise RuntimeError('Preview contains an unsupported field; no changes applied.')
            model = apps.get_model(label)
            row = model.objects.select_for_update().get(pk=change['pk'])
            for field, expected_value in change[expected_key].items():
                if getattr(row, field) != expected_value:
                    raise RuntimeError(f'Record changed since preview/apply: {label} #{row.pk}. Entire operation cancelled.')
                if change['before'][field].casefold() != change['after'][field].casefold():
                    raise RuntimeError('Preview contains a non-casing change; no changes applied.')
            locked.append((model, change))
        for model, change in locked:
            model.objects.filter(pk=change['pk']).update(**change[desired_key])
        for model, change in locked:
            values = model.objects.values(*change[desired_key]).get(pk=change['pk'])
            if values != change[desired_key]:
                raise RuntimeError('Stored values did not match; all changes rolled back.')
        after = protected_snapshot()
        if expected_snapshot != after:
            raise RuntimeError('Protected data changed; all casing changes rolled back.')
    return {'records': len(locked), 'only_selected_casing_changed': True,
            'protected_data_unchanged': True, 'protected_snapshot': after}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backup-dir', required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true')
    mode.add_argument('--restore', action='store_true')
    mode.add_argument('--verify', action='store_true')
    args = parser.parse_args()
    config = settings.DATABASES['default']
    if connection.vendor != 'postgresql' or config.get('HOST') not in ('localhost', '127.0.0.1', '::1'):
        raise SystemExit('Expected local PostgreSQL; no changes made.')
    directory = (ROOT / args.backup_dir).resolve()
    if not directory.is_relative_to(ROOT / 'data-backup') or directory == ROOT / 'data-backup':
        raise SystemExit('Use a dedicated backup directory inside data-backup.')
    directory.mkdir(parents=True, exist_ok=True)
    plan_path = directory / 'title-case-preview.json'
    if not args.apply and not args.restore and not args.verify:
        if plan_path.exists():
            raise SystemExit('Preview already exists; use a new backup directory to regenerate it.')
        plan = preview()
        plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding='utf-8')
        print(json.dumps({'mode': 'preview', 'records': plan['records'], 'fields': plan['fields'],
                          'preview': str(plan_path.relative_to(ROOT))}))
    else:
        plan = json.loads(plan_path.read_text(encoding='utf-8'))
        if plan['database'] != config['NAME']:
            raise SystemExit('Preview was made against a different database; no changes made.')
        if args.verify:
            for change in plan['changes']:
                model = apps.get_model(change['model'])
                actual = model.objects.values(*change['after']).get(pk=change['pk'])
                if actual != change['after']:
                    raise SystemExit('A previously normalized field differs; review it before changing anything.')
            pending = preview()
            print(json.dumps({'mode': 'verified', 'records': plan['records'], 'pending_changes': pending['records'],
                              'all_applied_values_match': True, 'database_changes': 0}))
            raise SystemExit(0 if pending['records'] == 0 else 1)
        if args.apply and plan['policy_sha256'] != hashlib.sha256((ROOT / 'backend/api/shared/title_case.py').read_bytes()).hexdigest():
            raise SystemExit('Formatting policy changed since preview; create a new preview first.')
        backup = dump_database(directory) if args.apply else None
        report = apply_plan(plan, restore=args.restore)
        report['mode'] = 'restored' if args.restore else 'applied'
        if backup:
            report['database_backup'] = backup
        (directory / f'title-case-{report["mode"]}.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        print(json.dumps({key: value for key, value in report.items() if key != 'protected_snapshot'}))
