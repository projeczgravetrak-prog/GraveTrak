"""Read-only Supabase schema audit and documentation export. Never runs migrations.

Uses the existing private connection file; exports metadata and aggregate counts,
never application rows, credentials, tokens, or uploaded documents.
"""
import argparse
import datetime as dt
import json
from pathlib import Path
import re
import sys
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]


def normalized_type(value):
    value = value.replace('varchar', 'character varying')
    value = re.sub(r',\s+', ',', value)
    return {'time': 'time without time zone', 'timestamp': 'timestamp without time zone'}.get(value, value)


def local_models():
    sys.path.insert(0, str(ROOT / 'backend'))
    import django
    from django.conf import settings
    # Independent settings: no local DB, storage, email or SMS configuration.
    settings.configure(
        SECRET_KEY='schema-documentation-offline', USE_TZ=True,
        DEFAULT_AUTO_FIELD='django.db.models.BigAutoField',
        INSTALLED_APPS=['django.contrib.auth', 'django.contrib.contenttypes',
                        'django.contrib.admin', 'django.contrib.sessions',
                        'rest_framework.authtoken', 'api'],
        DATABASES={'default': {'ENGINE': 'django.db.backends.postgresql',
                               'NAME': 'schema_documentation_offline'}},
    )
    django.setup()
    from django.apps import apps
    from django.db import connections
    from django.db.migrations.loader import MigrationLoader
    from django.db.migrations.autodetector import MigrationAutodetector
    from django.db.migrations.state import ProjectState
    loader = MigrationLoader(None)
    changes = MigrationAutodetector(loader.project_state(), ProjectState.from_apps(apps)).changes(graph=loader.graph)
    drift = {app: [{'name': migration.name,
                    'operations': [operation.describe() for operation in migration.operations]}
                   for migration in migrations] for app, migrations in changes.items()}
    return apps, loader, connections['default'], drift, django.get_version()


def describe_models(apps, connection):
    from django.db.models import NOT_PROVIDED
    from django.db.migrations.recorder import MigrationRecorder
    output = []
    all_models = list(apps.get_models(include_auto_created=True)) + [MigrationRecorder.Migration]
    for model in sorted(all_models, key=lambda m: m._meta.db_table):
        meta = model._meta
        if not meta.managed or meta.proxy:
            continue
        table = {'schema': 'public', 'name': meta.db_table, 'model': meta.label,
                 'columns': [], 'constraints': [], 'indexes': []}
        for field in meta.local_fields:
            column = {'name': field.column, 'type': normalized_type(field.db_type(connection)),
                      'nullable': field.null, 'primary_key': field.primary_key,
                      'unique': field.unique, 'sql_default': None,
                      'identity': field.get_internal_type() in ('AutoField', 'BigAutoField', 'SmallAutoField'),
                      'orm_default': None, 'choices': list(field.flatchoices or []),
                      'orm_on_delete': None}
            if field.default is not NOT_PROVIDED:
                default = field.default
                column['orm_default'] = (getattr(default, '__name__', str(default)) + '()') if callable(default) else default
            if field.auto_created and field.primary_key:
                column['orm_default'] = 'automatic identity'
            if getattr(field, 'auto_now_add', False):
                column['orm_default'] = 'auto_now_add (Django)'
            if getattr(field, 'auto_now', False):
                column['orm_default'] = 'auto_now (Django)'
            if field.primary_key or field.unique:
                table['constraints'].append({'name': f'{meta.db_table}_{field.column}_' + ('pk' if field.primary_key else 'unique'),
                    'kind': 'p' if field.primary_key else 'u', 'columns': [field.column]})
            if field.is_relation and (field.many_to_one or field.one_to_one):
                column['orm_on_delete'] = field.remote_field.on_delete.__name__
                table['constraints'].append({'name': f'{meta.db_table}_{field.column}_fk', 'kind': 'f',
                    'columns': [field.column], 'referenced_schema': 'public',
                    'referenced_table': field.related_model._meta.db_table,
                    'referenced_columns': [field.target_field.column], 'delete_action': 'a',
                    'deferrable': True, 'initially_deferred': True,
                    'orm_on_delete': column['orm_on_delete']})
            check = field.db_parameters(connection).get('check')
            if check:
                table['constraints'].append({'name': f'{field.column}_type_check', 'kind': 'c',
                                              'columns': [field.column], 'definition': check})
            table['columns'].append(column)
            if field.db_index and not field.unique:
                table['indexes'].append({'name': field.column + ' (implicit Django index)', 'fields': [field.column]})
        for fields in meta.unique_together:
            table['constraints'].append({'name': '_'.join(fields) + '_unique', 'kind': 'u',
                                         'columns': [meta.get_field(f).column for f in fields]})
        for constraint in meta.constraints:
            fields = [meta.get_field(f).column for f in getattr(constraint, 'fields', [])]
            condition = getattr(constraint, 'condition', None)
            table['constraints'].append({'name': constraint.name,
                'kind': 'u' if constraint.__class__.__name__ == 'UniqueConstraint' else 'c',
                'columns': fields, 'condition': str(condition) if condition is not None else None,
                'definition': str(getattr(constraint, 'check', '') or '')})
        for index in meta.indexes:
            table['indexes'].append({'name': index.name, 'fields': list(index.fields),
                                      'condition': str(index.condition) if index.condition is not None else None})
        output.append(table)
    return output


def inspect_live(config):
    import psycopg
    from psycopg import sql
    from psycopg.rows import dict_row
    connection = psycopg.connect(host=config['host'], port=config['port'], dbname=config['database'],
        user=config['user'], password=config['password'], sslmode='require', connect_timeout=15,
        options='-c default_transaction_read_only=on -c statement_timeout=20000', row_factory=dict_row)
    connection.read_only = True
    connection.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
    with connection:
        with connection.cursor() as cursor:
            cursor.execute('SET LOCAL statement_timeout = 20000')
            cursor.execute("SELECT current_setting('server_version') AS postgres_version, "
                           "current_setting('transaction_read_only') AS transaction_read_only, "
                           "current_setting('transaction_isolation') AS transaction_isolation")
            info = cursor.fetchone()
            assert info['transaction_read_only'] == 'on'
            cursor.execute("SELECT schemaname AS name, count(*)::int AS tables FROM pg_tables "
                           "WHERE schemaname NOT IN ('pg_catalog','information_schema') GROUP BY schemaname ORDER BY schemaname")
            info['schemas'] = cursor.fetchall()
            cursor.execute("SELECT app, name, applied FROM public.django_migrations ORDER BY app, name")
            migrations = cursor.fetchall()
            cursor.execute("SELECT c.oid, n.nspname AS schema, c.relname AS name, c.relrowsecurity AS rls_enabled, "
                "c.relforcerowsecurity AS rls_forced, obj_description(c.oid) AS comment "
                "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
                "WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname")
            tables = cursor.fetchall()
            for table in tables:
                cursor.execute("SELECT a.attname AS name, format_type(a.atttypid,a.atttypmod) AS type, "
                    "NOT a.attnotnull AS nullable, pg_get_expr(d.adbin,d.adrelid) AS sql_default, "
                    "a.attidentity AS identity, a.attgenerated AS generated, col_description(a.attrelid,a.attnum) AS comment "
                    "FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum "
                    "WHERE a.attrelid=%s AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum", (table['oid'],))
                table['columns'] = cursor.fetchall()
                cursor.execute("SELECT con.conname AS name, con.contype AS kind, "
                    "ARRAY(SELECT attname FROM unnest(con.conkey) WITH ORDINALITY k(num,ord) "
                    "JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=k.num ORDER BY k.ord) AS columns, "
                    "rn.nspname AS referenced_schema, rc.relname AS referenced_table, "
                    "ARRAY(SELECT attname FROM unnest(con.confkey) WITH ORDINALITY k(num,ord) "
                    "JOIN pg_attribute a ON a.attrelid=con.confrelid AND a.attnum=k.num ORDER BY k.ord) AS referenced_columns, "
                    "con.confdeltype AS delete_action, con.condeferrable AS deferrable, "
                    "con.condeferred AS initially_deferred, con.convalidated AS validated, "
                    "pg_get_constraintdef(con.oid) AS definition "
                    "FROM pg_constraint con LEFT JOIN pg_class rc ON rc.oid=con.confrelid "
                    "LEFT JOIN pg_namespace rn ON rn.oid=rc.relnamespace WHERE con.conrelid=%s ORDER BY con.conname", (table['oid'],))
                table['constraints'] = cursor.fetchall()
                cursor.execute("SELECT ic.relname AS name, i.indisunique AS unique, i.indisprimary AS primary_key, "
                    "i.indisvalid AS valid, pg_get_indexdef(i.indexrelid) AS definition, "
                    "pg_get_expr(i.indpred,i.indrelid) AS condition, "
                    "ARRAY(SELECT attname FROM unnest(i.indkey::smallint[]) WITH ORDINALITY k(num,ord) "
                    "JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num "
                    "WHERE k.ord<=i.indnkeyatts ORDER BY k.ord) AS columns "
                    "FROM pg_index i JOIN pg_class ic ON ic.oid=i.indexrelid WHERE i.indrelid=%s ORDER BY ic.relname", (table['oid'],))
                table['indexes'] = cursor.fetchall()
                cursor.execute(sql.SQL('SELECT count(*) AS count FROM {}.{}').format(sql.Identifier(table['schema']), sql.Identifier(table['name'])))
                table['row_count'] = cursor.fetchone()['count']
                del table['oid']
            print(f'Inspected {len(tables)} live tables in a read-only snapshot.', flush=True)
            violations = []
            for table in tables:
                for fk in (c for c in table['constraints'] if c['kind'] == 'f'):
                    nonnull = sql.SQL(' AND ').join(sql.SQL('c.{} IS NOT NULL').format(sql.Identifier(c)) for c in fk['columns'])
                    join = sql.SQL(' AND ').join(sql.SQL('p.{} = c.{}').format(sql.Identifier(p), sql.Identifier(c))
                        for c, p in zip(fk['columns'], fk['referenced_columns']))
                    query = sql.SQL('SELECT count(*) AS count FROM {}.{} c WHERE {} AND NOT EXISTS '
                        '(SELECT 1 FROM {}.{} p WHERE {})').format(sql.Identifier(table['schema']), sql.Identifier(table['name']),
                        nonnull, sql.Identifier(fk['referenced_schema']), sql.Identifier(fk['referenced_table']), join)
                    cursor.execute(query)
                    count = cursor.fetchone()['count']
                    if count:
                        violations.append({'table': table['name'], 'constraint': fk['name'], 'orphan_count': count})
            aggregates = {}
            for table_name, column in [('api_burialapplication','status'), ('api_burialplot','status'),
                ('api_columbariumslot','status'), ('api_grave','status'), ('api_userprofile','role')]:
                if any(t['name'] == table_name for t in tables):
                    cursor.execute(sql.SQL('SELECT {} AS value, count(*) AS count FROM public.{} GROUP BY {} ORDER BY {}').format(
                        sql.Identifier(column), sql.Identifier(table_name), sql.Identifier(column), sql.Identifier(column)))
                    aggregates[table_name + '.' + column] = cursor.fetchall()
            cursor.execute("SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants "
                           "WHERE table_schema='public' AND grantee IN ('anon','authenticated') ORDER BY table_name,grantee,privilege_type")
            info['supabase_api_role_grants'] = cursor.fetchall()
            cursor.execute("SELECT tablename, policyname, roles::text, cmd FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname")
            info['public_rls_policies'] = cursor.fetchall()
    return info, tables, migrations, violations, aggregates


def compare_tables(expected, actual):
    expected = {t['name']: t for t in expected}
    actual = {t['name']: t for t in actual}
    result = {'missing_tables': sorted(expected.keys() - actual.keys()),
              'extra_tables': sorted(actual.keys() - expected.keys()), 'table_differences': []}
    def signature(c):
        return (c['kind'], tuple(c['columns']), c.get('referenced_schema'),
                c.get('referenced_table'), tuple(c.get('referenced_columns') or []))
    for name in sorted(expected.keys() & actual.keys()):
        exp, act = expected[name], actual[name]
        ec, ac = {c['name']: c for c in exp['columns']}, {c['name']: c for c in act['columns']}
        diff = {'table': name, 'missing_columns': sorted(ec.keys() - ac.keys()),
                'extra_columns': sorted(ac.keys() - ec.keys()), 'changed_columns': []}
        for col in sorted(ec.keys() & ac.keys()):
            if normalized_type(ec[col]['type']) != normalized_type(ac[col]['type']) or ec[col]['nullable'] != ac[col]['nullable']:
                diff['changed_columns'].append({'column': col,
                    'expected': {'type': ec[col]['type'], 'nullable': ec[col]['nullable']},
                    'live': {'type': ac[col]['type'], 'nullable': ac[col]['nullable']}})
        # Compare physical PK/UNIQUE/FK structure, excluding partial/expression unique constraints.
        expected_constraints = {signature(c) for c in exp['constraints'] if c['kind'] in ('p','u','f') and not c.get('condition')}
        actual_constraints = {signature(c) for c in act['constraints'] if c['kind'] in ('p','u','f') and not c.get('condition')}
        diff['missing_key_relationships'] = [list(c) for c in sorted(expected_constraints - actual_constraints, key=str)]
        diff['extra_key_relationships'] = [list(c) for c in sorted(actual_constraints - expected_constraints, key=str)]
        if any(diff[key] for key in diff if key != 'table'):
            result['table_differences'].append(diff)
    return result


def quoted(text):
    return "'" + str(text).replace('\\', '\\\\').replace("'", "\\'").replace('\n', '\\n').replace('\r', '') + "'"


def unique_columns(table):
    return {tuple(c['columns']) for c in table['constraints'] if c['kind'] in ('u','p') and not c.get('condition')}


def export_dbml(tables, title, target=False):
    lines = [f'// {title}', '// Generated by scripts/export_database_schema.py; PostgreSQL public schema.',
             '// ORM defaults, choices and deletion behavior are notes, not SQL defaults/actions.',
             'Project GraveTrak {', "  database_type: 'PostgreSQL'", f'  Note: {quoted(title)}', '}', '']
    refs = []
    for table in tables:
        lines.append(f'Table public.{table["name"]} {{')
        uniques = unique_columns(table)
        pks = {col for c in table['constraints'] if c['kind'] == 'p' for col in c['columns']}
        for column in table['columns']:
            name = column['name']
            options = ['pk'] if name in pks else []
            if not column['nullable']:
                options.append('not null')
            if (name,) in uniques and name not in pks:
                options.append('unique')
            if column.get('identity'):
                options.append('increment')
            notes = []
            if column.get('sql_default') is not None:
                options.append('default: `' + column['sql_default'].replace('`','') + '`')
            if target and column.get('orm_default') is not None:
                notes.append('Django default: ' + json.dumps(column['orm_default'], ensure_ascii=False))
            if column.get('choices'):
                notes.append('Django choices: ' + ', '.join(str(v) for v, label in column['choices']))
            if column.get('orm_on_delete'):
                notes.append('Django on_delete=' + column['orm_on_delete'] + '; SQL ON DELETE NO ACTION')
            if notes:
                options.append('note: ' + quoted('; '.join(notes)))
            lines.append(f'  {name} "{column["type"]}"' + (' [' + ', '.join(options) + ']' if options else ''))
        composites = sorted(cols for cols in uniques if len(cols) > 1)
        if composites:
            lines.append('  indexes {')
            lines += ['    (' + ', '.join(cols) + ') [unique]' for cols in composites]
            lines.append('  }')
        notes = [c['name'] + ': ' + (c.get('definition') or 'UNIQUE (' + ', '.join(c['columns']) + ')')
                 + ('; condition: ' + c['condition'] if c.get('condition') else '')
                 for c in table['constraints'] if c['kind'] == 'c' or c.get('condition')]
        notes += [i['name'] + ': ' + i['definition'] for i in table['indexes'] if i.get('condition')]
        if notes:
            lines.append('  Note: ' + quoted('\n'.join(notes)))
        lines += ['}', '']
        for fk in (c for c in table['constraints'] if c['kind'] == 'f'):
            child = ', '.join(fk['columns'])
            parent = ', '.join(fk['referenced_columns'])
            if len(fk['columns']) > 1:
                child, parent = '(' + child + ')', '(' + parent + ')'
            child_ref = f'public.{table["name"]}.{child}'
            parent_ref = f'{fk["referenced_schema"]}.{fk["referenced_table"]}.{parent}'
            # DBML short-form one-to-one treats its second endpoint as the FK.
            if tuple(fk['columns']) in uniques:
                refs.append(f'Ref: {parent_ref} - {child_ref}')
            else:
                refs.append(f'Ref: {child_ref} > {parent_ref}')
    return '\n'.join(lines + refs) + '\n'


def dictionary(tables, title, target=False):
    lines = [f'# {title}', '', 'Types and nullable columns use PostgreSQL semantics. PK = primary key; UQ = single-column unique;',
             'FK = foreign key. Composite and conditional uniqueness appears beneath each table.', '',
             'Django `choices` are application validation, not PostgreSQL enum types. ORM defaults and',
             '`on_delete` are application behavior; SQL defaults and foreign-key actions are documented separately.', '']
    if target:
        lines += ['This projection uses the latest migration state after confirming that model definitions match it.',
                  'Implicit key/check/index names below are descriptive labels; Django determines their physical names.', '']
    for table in tables:
        lines += [f'## `{table["name"]}`', '']
        if 'row_count' in table:
            lines += [f'Rows at audit: **{table["row_count"]:,}**.', '']
        pks = {col for c in table['constraints'] if c['kind'] == 'p' for col in c['columns']}
        uniques = unique_columns(table)
        fks = {col: c for c in table['constraints'] if c['kind'] == 'f' for col in c['columns']}
        lines += ['| Column | PostgreSQL type | Nullable | Key / reference | Default / notes |',
                  '| --- | --- | --- | --- | --- |']
        def cell(value):
            return str(value).replace('|', '\\|').replace('\n',' ')
        for col in table['columns']:
            key = ['PK'] if col['name'] in pks else (['UQ'] if (col['name'],) in uniques else [])
            notes = []
            if col['name'] in fks:
                fk = fks[col['name']]
                key.append('FK → `' + fk['referenced_table'] + '.' + ','.join(fk['referenced_columns']) + '`')
                if fk.get('orm_on_delete'):
                    notes.append('ORM on_delete: ' + fk['orm_on_delete'])
            if col.get('identity'):
                notes.append('identity')
            if col.get('sql_default') is not None:
                notes.append('SQL: `' + col['sql_default'] + '`')
            if target and col.get('orm_default') is not None:
                notes.append('ORM: `' + json.dumps(col['orm_default'], ensure_ascii=False) + '`')
            if col.get('choices'):
                notes.append('Choices: ' + ', '.join('`' + str(v) + '`' for v, label in col['choices']))
            lines.append('| ' + ' | '.join(cell(v) for v in ['`' + col['name'] + '`', '`' + col['type'] + '`',
                'Yes' if col['nullable'] else 'No', '; '.join(key) or '—', '; '.join(notes) or '—']) + ' |')
        lines += ['', 'Constraints:', '']
        for con in table['constraints']:
            definition = con.get('definition') or (con['kind'] + ' (' + ', '.join(con['columns']) + ')')
            if con.get('condition'):
                definition += '; condition: ' + con['condition']
            lines.append('- `' + con['name'] + '`: ' + definition)
        if table['indexes']:
            lines += ['', 'Indexes:', '']
            for index in table['indexes']:
                lines.append('- `' + index['name'] + '`: ' + (index.get('definition') or ', '.join(index.get('fields', []))))
        lines.append('')
    return '\n'.join(lines)


CORE = {'auth_user', 'api_userprofile', 'api_cemetery', 'api_cemeterysection', 'api_cemeterypathway',
        'api_burialplot', 'api_columbariumslot', 'api_burialapplication', 'api_burialdocument', 'api_deathcertificatereview',
        'api_familycompositionmember', 'api_interviewschedule', 'api_burialrecord',
        'api_burialverificationevent', 'api_maintenancereport', 'api_citizenrequest'}


def overview(tables):
    selected = {t['name']: t for t in tables if t['name'] in CORE}
    lines = ['erDiagram', '    direction LR']
    for name, table in selected.items():
        pks = {col for c in table['constraints'] if c['kind'] == 'p' for col in c['columns']}
        relevant = pks | {col for c in table['constraints'] if c['kind'] == 'f' and c['referenced_table'] in selected for col in c['columns']}
        lines.append('    ' + name + ' {')
        for col in table['columns']:
            if col['name'] in relevant:
                typename = re.sub(r'[^a-zA-Z0-9_]', '_', col['type'])
                flags = 'PK' if col['name'] in pks else ('FK, UK' if (col['name'],) in unique_columns(table) else 'FK')
                lines.append(f'        {typename} {col["name"]} {flags}')
        lines.append('    }')
    for name, table in selected.items():
        columns = {c['name']: c for c in table['columns']}
        for fk in (c for c in table['constraints'] if c['kind'] == 'f' and c['referenced_table'] in selected):
            parent = '|o' if any(columns[c]['nullable'] for c in fk['columns']) else '||'
            child = 'o|' if tuple(fk['columns']) in unique_columns(table) else 'o{'
            lines.append(f'    {fk["referenced_table"]} {parent}..{child} {name} : "{",".join(fk["columns"])}"')
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', type=Path, default=ROOT / '.tmp/supabase-demo/connection-private.json')
    parser.add_argument('--output', type=Path, default=ROOT / 'docs/database')
    parser.add_argument('--from-audit', type=Path, help='Regenerate documentation from a saved snapshot, without connecting to Supabase.')
    args = parser.parse_args()
    apps, loader, offline_connection, model_drift, django_version = local_models()
    latest = describe_models(loader.project_state().apps, offline_connection)
    print('Loaded local model and migration metadata without opening a Django database connection.', flush=True)
    if args.from_audit:
        saved = json.loads(args.from_audit.read_text(encoding='utf-8'))
        info, live, migrations, orphans, aggregates = (saved['database'], saved['live_tables'],
            saved['applied_migrations'], saved['foreign_key_orphans'], saved['aggregate_counts'])
    else:
        config = json.loads(args.config.read_text(encoding='utf-8-sig'))
        if not re.fullmatch(r'[a-zA-Z0-9.-]+\.pooler\.supabase\.com', config.get('host','')) or config.get('sslmode') != 'require':
            raise SystemExit('Expected a Supabase pooler configuration with SSL required.')
        info, live, migrations, orphans, aggregates = inspect_live(config)
    applied = {(m['app'],m['name']) for m in migrations}
    known = applied & loader.graph.nodes.keys()
    frontier = [node for node in known if not any(child.key in known for child in loader.graph.node_map[node].children)]
    historical = describe_models(loader.project_state(nodes=frontier).apps, offline_connection)
    historical_diff = compare_tables(historical, live)
    latest_diff = compare_tables(latest, live)
    pending = []
    planned = set()
    for leaf in loader.graph.leaf_nodes():
        for node in loader.graph.forwards_plan(leaf):
            if node in applied or node in planned:
                continue
            planned.add(node)
            migration = loader.disk_migrations[node]
            pending.append({'app': node[0], 'name': node[1],
                'operations': [op.describe() for op in migration.operations],
                'contains_data_migration': any(op.__class__.__name__ in ('RunPython','RunSQL') for op in migration.operations)})
    captured = saved['captured_at_asia_manila'] if args.from_audit else dt.datetime.now(ZoneInfo('Asia/Manila')).isoformat(timespec='seconds')
    latest_matches_live = not pending and not model_drift and not any(latest_diff.values())
    invalid = [{'table':t['name'],'constraint':c['name']} for t in live for c in t['constraints'] if not c.get('validated',True)]
    invalid_indexes = [{'table':t['name'],'index':i['name']} for t in live for i in t['indexes'] if not i.get('valid',True)]
    audit = {'captured_at_asia_manila': captured, 'source': 'configured Supabase project (private local connection file)',
        'read_only': True, 'django_version_used_for_introspection': django_version, 'database': info,
        'live_table_count': len(live), 'latest_code_table_count': len(latest),
        'live_api_table_count': sum(t['name'].startswith('api_') for t in live),
        'latest_code_api_table_count': sum(t['name'].startswith('api_') for t in latest),
        'latest_code_matches_live_structure': latest_matches_live,
        'applied_migrations': migrations, 'pending_migrations': pending,
        'model_vs_latest_migration_differences': model_drift,
        'live_vs_recorded_migrations': historical_diff, 'live_vs_latest_code': latest_diff,
        'foreign_key_orphans': orphans, 'unvalidated_constraints': invalid, 'invalid_indexes': invalid_indexes,
        'aggregate_counts': aggregates, 'live_tables': live, 'latest_code_tables': latest,
        'comparison_limits': ['Structure comparison checks table/column existence, PostgreSQL type, nullability and PK/UNIQUE/FK structure.',
            'Live check constraints, partial indexes, SQL defaults, RLS and grants are exported; their expressions are not normalized against Django.',
            'Latest-code projection uses Django migration state; implicit constraint/index names are descriptive, not guaranteed physical identifiers.',
            'No application rows, names, email addresses, password hashes, tokens, documents or credentials are exported.',
            'Supabase-managed auth/storage/realtime schemas are inventoried by table count but excluded from the GraveTrak ERD.',
            'Platform Data API enablement cannot be established from PostgreSQL grants alone.']}
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    def write(name, value):
        (output/name).write_text(value, encoding='utf-8')
    write('schema-audit.json', json.dumps(audit, indent=2, ensure_ascii=False, default=str) + '\n')
    write('live-schema.dbml', export_dbml(live, 'Verified live Supabase schema; captured ' + captured))
    latest_label = 'matches verified Supabase schema structure' if latest_matches_live else 'NOT yet deployed to Supabase'
    write('latest-code-schema.dbml', export_dbml(latest, 'Latest local Django code; ' + latest_label + '; captured ' + captured, True))
    write('live-data-dictionary.md', dictionary(live, 'Verified live Supabase data dictionary'))
    write('latest-code-data-dictionary.md', dictionary(latest, 'Latest local code data dictionary (' + latest_label + ')', True))
    write('live-overview.mmd', overview(live))
    write('latest-code-overview.mmd', overview(latest))
    summary = {k:audit[k] for k in ('captured_at_asia_manila','live_table_count','latest_code_table_count','live_api_table_count','latest_code_api_table_count',
                                   'model_vs_latest_migration_differences','live_vs_recorded_migrations','live_vs_latest_code',
                                   'foreign_key_orphans','unvalidated_constraints','invalid_indexes')}
    summary['pending_migrations'] = [m['name'] for m in pending]
    summary['rows'] = {t['name']:t['row_count'] for t in live}
    print(json.dumps(summary, indent=2, default=str))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Provider exceptions can contain connection details. Do not echo secrets.
        print(f'Schema export failed: {type(error).__name__}.', file=sys.stderr)
        raise SystemExit(1)
