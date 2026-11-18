from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [('api', '0046_burialrecord_deceased_gender'), migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.AddField(model_name='operationsreport', name='archived_at', field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name='operationsreport', name='archived_by', field=models.ForeignKey(blank=True, null=True,
            on_delete=django.db.models.deletion.PROTECT, related_name='archived_operations_reports', to=settings.AUTH_USER_MODEL)),
        migrations.AddField(model_name='operationsreport', name='archive_reason', field=models.CharField(blank=True, default='', max_length=500)),
        migrations.AddField(model_name='operationsreport', name='restored_at', field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name='operationsreport', name='restored_by', field=models.ForeignKey(blank=True, null=True,
            on_delete=django.db.models.deletion.PROTECT, related_name='restored_operations_reports', to=settings.AUTH_USER_MODEL)),
    ]
