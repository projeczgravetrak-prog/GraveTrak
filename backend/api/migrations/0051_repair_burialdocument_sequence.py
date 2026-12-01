from django.db import migrations


def repair_burial_document_sequence(apps, schema_editor):
    """Realign PostgreSQL's document ID sequence after imported/restored data."""
    if schema_editor.connection.vendor != 'postgresql':
        return

    document_model = apps.get_model('api', 'BurialDocument')
    table_name = document_model._meta.db_table
    quoted_table = schema_editor.quote_name(table_name)
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            f"""
            SELECT setval(
                pg_get_serial_sequence(%s, 'id'),
                COALESCE(MAX(id), 0) + 1,
                false
            )
            FROM {quoted_table}
            """,
            [table_name],
        )


class Migration(migrations.Migration):
    dependencies = [
        ('api', '0050_passwordresetchallenge'),
    ]

    operations = [
        migrations.RunPython(repair_burial_document_sequence, migrations.RunPython.noop),
    ]
