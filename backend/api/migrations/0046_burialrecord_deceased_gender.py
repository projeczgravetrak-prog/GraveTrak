from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('api', '0045_mayor_record_archive')]
    operations = [
        migrations.AddField(
            model_name='burialrecord', name='deceased_gender',
            field=models.CharField(blank=True, default='', max_length=10,
                                   choices=[('M', 'Male'), ('F', 'Female'), ('O', 'Other')]),
        ),
    ]
