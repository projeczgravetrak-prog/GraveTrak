"""Read-only shared-database preflight. Never migrate, restore, seed or upload."""
import json
import os
import re
from urllib.parse import urlsplit


def inspect_shared_database():
    import psycopg
    from psycopg import sql
    from export_database_schema import local_models

    required = ('DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD',
                'SUPABASE_S3_ENDPOINT_URL', 'SUPABASE_S3_BUCKET',
                'SUPABASE_S3_REGION', 'SUPABASE_S3_ACCESS_KEY_ID', 'SUPABASE_S3_SECRET_ACCESS_KEY')
    if any(not os.environ.get(name, '').strip() for name in required):
        raise ValueError('Run START-SUPABASE.ps1 after saving the private database and storage configuration.')
    if (os.environ.get('DB_ENGINE') != 'postgresql'
            or not re.fullmatch(r'[a-zA-Z0-9.-]+\.pooler\.supabase\.com', os.environ['DB_HOST'])
            or os.environ['DB_PORT'] != '5432'
            or os.environ['DB_NAME'] != 'postgres'
            or not re.fullmatch(r'postgres\.[a-z0-9]+', os.environ['DB_USER'])
            or os.environ.get('DB_SSLMODE') != 'require'
            or os.environ.get('DJANGO_MEDIA_STORAGE') != 'supabase'):
        raise ValueError('Shared mode requires the Supabase session pooler on port 5432, SSL and cloud storage.')
    project_ref = os.environ['DB_USER'].rsplit('.', 1)[-1]
    endpoint = urlsplit(os.environ['SUPABASE_S3_ENDPOINT_URL'])
    if (endpoint.scheme != 'https' or endpoint.hostname != project_ref + '.storage.supabase.co'
            or endpoint.path.rstrip('/') != '/storage/v1/s3' or endpoint.port not in (None, 443)
            or endpoint.query or endpoint.fragment or endpoint.username or endpoint.password):
        raise ValueError('Document storage must use the same Supabase project HTTPS S3 endpoint.')

    _, loader, _, model_drift, _ = local_models()
    wanted = set()
    for leaf in loader.graph.leaf_nodes():
        wanted.update(loader.graph.forwards_plan(leaf))
    report = {'read_only': True, 'project_ref': project_ref}
    sample_key = None
    with psycopg.connect(host=os.environ['DB_HOST'], port=os.environ['DB_PORT'],
                        dbname=os.environ['DB_NAME'], user=os.environ['DB_USER'],
                        password=os.environ['DB_PASSWORD'], sslmode='require', connect_timeout=15,
                        options='-c default_transaction_read_only=on -c statement_timeout=15000') as connection:
        connection.read_only = True
        connection.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
        with connection.cursor() as cursor:
            cursor.execute('SET LOCAL statement_timeout = 15000')
            cursor.execute("SELECT current_setting('transaction_read_only')")
            if cursor.fetchone()[0] != 'on':
                raise RuntimeError('Read-only mode could not be confirmed.')
            cursor.execute("SELECT to_regclass('public.django_migrations')")
            if cursor.fetchone()[0] is None:
                report.update(ready=False, reason='The selected database has no GraveTrak migration history.')
                return report
            cursor.execute('SELECT app, name FROM public.django_migrations')
            applied = set(cursor.fetchall())
            report['pending_migrations'] = ['.'.join(node) for node in sorted(wanted - applied)]
            report['inconsistent_migration_history'] = [
                '.'.join(node) for node in sorted(applied & wanted)
                if any(parent.key not in applied for parent in loader.graph.node_map[node].parents)
            ]
            report['local_model_migration_drift'] = bool(model_drift)
            counts = {}
            for table in ('auth_user', 'api_cemetery', 'api_burialapplication', 'api_burialdocument', 'api_columbariumslot'):
                cursor.execute('SELECT to_regclass(%s)', ('public.' + table,))
                if cursor.fetchone()[0] is not None:
                    cursor.execute(sql.SQL('SELECT COUNT(*) FROM public.{}').format(sql.Identifier(table)))
                    counts[table] = cursor.fetchone()[0]
            report['record_counts'] = counts
            bucket_id = os.environ['SUPABASE_S3_BUCKET']
            cursor.execute('SELECT public FROM storage.buckets WHERE id=%s', (bucket_id,))
            bucket = cursor.fetchone()
            report['private_document_bucket_exists'] = bucket is not None and not bucket[0]
            if bucket is not None and 'api_burialdocument' in counts:
                cursor.execute("SELECT COUNT(*) FROM public.api_burialdocument d "
                               "WHERE d.document_file IS NOT NULL AND d.document_file<>'' "
                               "AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id=%s AND o.name=d.document_file)",
                               (bucket_id,))
                report['document_references_missing_from_bucket'] = cursor.fetchone()[0]
                cursor.execute("SELECT document_file FROM public.api_burialdocument WHERE document_file IS NOT NULL AND document_file<>'' ORDER BY id LIMIT 1")
                sample = cursor.fetchone()
                sample_key = sample[0] if sample else None
    try:
        import boto3
        from botocore.config import Config
        client = boto3.client('s3', endpoint_url=os.environ['SUPABASE_S3_ENDPOINT_URL'],
                              region_name=os.environ['SUPABASE_S3_REGION'],
                              aws_access_key_id=os.environ['SUPABASE_S3_ACCESS_KEY_ID'],
                              aws_secret_access_key=os.environ['SUPABASE_S3_SECRET_ACCESS_KEY'],
                              config=Config(signature_version='s3v4', s3={'addressing_style': 'path'},
                                            connect_timeout=5, read_timeout=10, retries={'max_attempts': 1}))
        try:
            if sample_key:
                client.head_object(Bucket=bucket_id, Key=sample_key)
            else:
                client.head_bucket(Bucket=bucket_id)
        finally:
            client.close()
        report['s3_access_verified'] = True
        report['sample_document_headers_checked'] = 1 if sample_key else 0
    except ModuleNotFoundError:
        raise
    except Exception as error:
        report['s3_access_verified'] = False
        report['s3_error_type'] = type(error).__name__
    report['storage_check_scope'] = 'Bucket privacy, all document object-key references, and S3 HEAD access; file contents are not downloaded or verified.'
    report['ready'] = (not report['pending_migrations'] and not report['inconsistent_migration_history']
                       and not model_drift and report['private_document_bucket_exists']
                       and report.get('document_references_missing_from_bucket', 0) == 0
                       and report['s3_access_verified']
                       and 'api_burialapplication' in report['record_counts'])
    if report['pending_migrations']:
        report['next_step'] = 'The coordinator must back up and verify the pending migration before updating the shared database once.'
    elif not report['ready']:
        report['next_step'] = 'Review migration history and shared document-storage findings before starting.'
    return report


def main():
    try:
        report = inspect_shared_database()
    except (ValueError, ModuleNotFoundError) as error:
        # These local validation messages never include credentials.
        report = {'ready': False, 'read_only': True, 'error_type': type(error).__name__,
                  'next_step': ('Install backend/requirements.txt using the selected Python environment.'
                                if isinstance(error, ModuleNotFoundError) else str(error))}
    except Exception as error:
        # Provider errors can include connection details. Do not print their text.
        report = {'ready': False, 'read_only': True, 'error_type': type(error).__name__,
                  'next_step': 'Check the shared project connection, storage settings and internet access.'}
    print(json.dumps(report, indent=2))
    return 0 if report.get('ready') else 2


if __name__ == '__main__':
    raise SystemExit(main())
