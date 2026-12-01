from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('api', '0048_death_certificate_cause_review'),
    ]

    operations = [
        migrations.CreateModel(
            name='NicheOccupantArchive',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('niche_id', models.CharField(max_length=50)),
                ('niche_created_at', models.DateTimeField()),
                ('cemetery_map', models.CharField(choices=[('old', 'Old Cemetery Map'), ('new', 'New Cemetery Map')], max_length=16)),
                ('section', models.CharField(max_length=50)),
                ('floor', models.IntegerField()),
                ('col', models.IntegerField()),
                ('slot_index', models.PositiveSmallIntegerField()),
                ('name', models.CharField(max_length=255)),
                ('reason', models.CharField(blank=True, max_length=500)),
                ('archived_at', models.DateTimeField(auto_now_add=True)),
                ('restored_at', models.DateTimeField(blank=True, null=True)),
                ('archived_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('restored_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['-archived_at', '-pk']},
        ),
    ]
