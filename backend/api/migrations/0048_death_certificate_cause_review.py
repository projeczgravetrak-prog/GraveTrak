from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('api', '0047_operationsreport_archive'),
    ]

    operations = [
        migrations.AddField(
            model_name='burialdocument',
            name='file_version',
            field=models.UUIDField(default=uuid.uuid4, editable=False),
        ),
        migrations.CreateModel(
            name='DeathCertificateReview',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('document_version', models.UUIDField()),
                ('extracted_cause', models.TextField(blank=True, default='')),
                ('cause_of_death', models.TextField(blank=True, default='')),
                ('scan_status', models.CharField(choices=[('not_scanned', 'Not scanned'), ('extracted', 'For confirmation'), ('unreadable', 'Manual entry needed')], default='not_scanned', max_length=24)),
                ('scan_message', models.CharField(blank=True, default='', max_length=255)),
                ('source', models.CharField(blank=True, choices=[('ocr', 'Confirmed scan'), ('manual', 'Manual entry')], default='', max_length=16)),
                ('verified_at', models.DateTimeField(blank=True, null=True)),
                ('scanned_at', models.DateTimeField(blank=True, null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('document', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='cause_review', to='api.burialdocument')),
                ('verified_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='cause_of_death_reviews', to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
