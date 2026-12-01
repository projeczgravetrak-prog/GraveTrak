from django.db import migrations


def repair_known_postgres_sequences(apps, schema_editor):
    """Repair sequences used by the document submission transaction."""
    connection = schema_editor.connection
    if connection.vendor != 'postgresql':
        return

    with connection.cursor() as cursor:
        for table_name in ('api_burialdocument', 'api_notification'):
            quoted_table = connection.ops.quote_name(table_name)
            cursor.execute(f'SELECT COALESCE(MAX(id), 0) FROM {quoted_table}')
            next_id = cursor.fetchone()[0] + 1
            cursor.execute(
                "SELECT setval(pg_get_serial_sequence(%s, 'id'), %s, false)",
                [table_name, next_id],
            )


class Migration(migrations.Migration):
    dependencies = [
        ('api', '0052_repair_postgres_id_sequences'),
    ]

    operations = [
        migrations.RunPython(repair_known_postgres_sequences, migrations.RunPython.noop),
    ]
