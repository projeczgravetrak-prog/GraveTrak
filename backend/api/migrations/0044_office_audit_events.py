from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL), ('api', '0043_individual_niche_layout')]
    operations = [migrations.CreateModel(
        name='OfficeAuditEvent',
        fields=[
            ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
            ('office', models.CharField(choices=[('mayor', "Mayor's Office"), ('planning', 'CPDO'), ('staff', 'Cemetery Office')], max_length=16)),
            ('actor_name', models.CharField(max_length=255)),
            ('action', models.CharField(max_length=160)),
            ('resource', models.CharField(blank=True, max_length=64)),
            ('target_id', models.CharField(blank=True, max_length=128)),
            ('details', models.CharField(blank=True, max_length=500)),
            ('created_at', models.DateTimeField(auto_now_add=True)),
            ('actor', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='office_audit_events', to=settings.AUTH_USER_MODEL)),
        ],
        options={'ordering': ['-created_at', '-id'], 'indexes': [models.Index(fields=['office', '-created_at', '-id'], name='office_audit_recent_idx')]},
    )]
