from django.db import migrations, models


def repair_all_model_id_sequences(apps, schema_editor):
    """Align every Django AutoField sequence with the table's max primary key."""
    connection = schema_editor.connection
    if connection.vendor != 'postgresql':
        return

    with connection.cursor() as cursor:
        for model in apps.get_models():
            primary_key = model._meta.pk
            if not isinstance(primary_key, (models.AutoField, models.BigAutoField)):
                continue

            table_name = model._meta.db_table
            column_name = primary_key.column
            quoted_table = connection.ops.quote_name(table_name)
            cursor.execute(
                f'SELECT COALESCE(MAX({connection.ops.quote_name(column_name)}), 0) FROM {quoted_table}'
            )
            next_id = cursor.fetchone()[0] + 1
            cursor.execute(
                'SELECT pg_get_serial_sequence(%s, %s)',
                [table_name, column_name],
            )
            sequence_name = cursor.fetchone()[0]
            if sequence_name:
                cursor.execute(
                    'SELECT setval(%s::regclass, %s, false)',
                    [sequence_name, next_id],
                )


class Migration(migrations.Migration):
    dependencies = [
        ('api', '0053_repair_notification_and_document_sequences'),
    ]

    operations = [
        migrations.RunPython(repair_all_model_id_sequences, migrations.RunPython.noop),
    ]
