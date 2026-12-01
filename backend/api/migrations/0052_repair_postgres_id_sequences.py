from django.db import migrations


def repair_postgres_id_sequences(apps, schema_editor):
    """Align every public-table id sequence with its current maximum id."""
    connection = schema_editor.connection
    if connection.vendor != 'postgresql':
        return

    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT table_namespace.nspname, tbl.relname,
                   sequence_namespace.nspname, seq.relname
            FROM pg_class AS seq
            JOIN pg_depend AS dependency
              ON dependency.objid = seq.oid
             AND dependency.deptype = 'a'
            JOIN pg_class AS tbl
              ON tbl.oid = dependency.refobjid
            JOIN pg_namespace AS table_namespace
              ON table_namespace.oid = tbl.relnamespace
            JOIN pg_namespace AS sequence_namespace
              ON sequence_namespace.oid = seq.relnamespace
            JOIN pg_attribute AS column_info
              ON column_info.attrelid = tbl.oid
             AND column_info.attnum = dependency.refobjsubid
            WHERE seq.relkind = 'S'
              AND table_namespace.nspname = 'public'
              AND column_info.attname = 'id'
            """
        )
        sequences = cursor.fetchall()

        for table_schema, table_name, sequence_schema, sequence_name in sequences:
            table = (
                f'{connection.ops.quote_name(table_schema)}.'
                f'{connection.ops.quote_name(table_name)}'
            )
            cursor.execute(
                f"""
                SELECT setval(
                    pg_get_serial_sequence(%s, 'id'),
                    COALESCE(MAX(id), 0) + 1,
                    false
                )
                FROM {table}
                """,
                [f'{table_schema}.{table_name}'],
            )


class Migration(migrations.Migration):
    dependencies = [
        ('api', '0051_repair_burialdocument_sequence'),
    ]

    operations = [
        migrations.RunPython(repair_postgres_id_sequences, migrations.RunPython.noop),
    ]
