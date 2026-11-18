from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL), ('api', '0044_office_audit_events')]
    operations = [
        migrations.CreateModel(
            name='MayorRecordArchive',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('archived_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('archived_by_name', models.CharField(max_length=255)),
                ('reason', models.CharField(blank=True, max_length=500)),
                ('restored_at', models.DateTimeField(blank=True, null=True)),
                ('application', models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='mayor_archive', to='api.burialapplication')),
                ('transfer_request', models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='mayor_archive', to='api.citizenrequest')),
                ('archived_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('restored_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['-archived_at', '-pk']},
        ),
        migrations.AddConstraint(model_name='mayorrecordarchive', constraint=models.CheckConstraint(
            name='mayor_archive_one_target', check=(models.Q(application__isnull=False, transfer_request__isnull=True)
                                                   | models.Q(application__isnull=True, transfer_request__isnull=False)))),
    ]
