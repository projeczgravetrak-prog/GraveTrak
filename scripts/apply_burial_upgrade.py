"""Apply additive burial migrations locally after an explicit pre-migration backup."""
import json
import os
import sys
from pathlib import Path
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gravetrak_backend.settings')
from django.conf import settings
if settings.DATABASES['default']['ENGINE'] != 'django.db.backends.postgresql' or settings.DATABASES['default'].get('HOST') not in ('localhost','127.0.0.1','::1'):
    raise SystemExit('Expected the configured local PostgreSQL database.')
backup = Path(__file__).resolve().parents[1] / '.tmp/burial-rollout/before-burial-confirmation.dump'
if '--apply' not in sys.argv or not backup.exists() or backup.stat().st_size < 1000:
    raise SystemExit('Requires --apply and a completed pre-migration pg_dump.')
settings.BREVO_EMAIL_ENABLED = False
settings.PHILSMS_ENABLED = False
import django
django.setup()
from django.core.management import call_command
from django.db import connection, transaction
from django.db.models import Count
from api.models import BurialApplication, ColumbariumSlot, BurialPlot, Notification, EmailOutbox, BurialRecord
def snapshot():
    return {
        'applications': list(BurialApplication.objects.values('id','status','burial_executed_date').order_by('id')),
        'niches': list(ColumbariumSlot.objects.values('id','status','name').order_by('id')),
        'plots': list(BurialPlot.objects.values('id','status').order_by('id')),
        'notifications': Notification.objects.count(), 'emails': EmailOutbox.objects.count(),
    }
with transaction.atomic():
    before=snapshot()
    call_command('migrate','api','0042',interactive=False,verbosity=1)
    after=snapshot()
    if before != after:
        raise RuntimeError('Unexpected change to existing occupancy, applications or notifications; migration rolled back.')
print(json.dumps({'migration':'applied','existing_records_unchanged':True,
    'verification_queue':list(BurialRecord.objects.values('verification').annotate(count=Count('id'))),
    'linked_applications':BurialRecord.objects.filter(application__isnull=False).count(),
    'notifications_added':after['notifications']-before['notifications'], 'emails_added':after['emails']-before['emails']}))

# Read-only API smoke checks with an existing authorized local profile.
from rest_framework.test import APIRequestFactory, force_authenticate
from api.models import UserProfile
from api.offices.cemetery.burial_records import BurialRecordViewSet
from api.offices.cpdo.views import ColumbariumViewSet
from api.shared.reports import report_analytics_view
profile=UserProfile.objects.select_related('user').filter(role='mayor').first()
if not profile: raise SystemExit('No Mayor profile available for a read-only API smoke check.')
factory=APIRequestFactory()
with transaction.atomic():
    with connection.cursor() as cursor: cursor.execute('SET TRANSACTION READ ONLY')
    for label,view,url in [
        ('burial_records',BurialRecordViewSet.as_view({'get':'list'}),'/api/burial-records/'),
        ('active_niches',ColumbariumViewSet.as_view({'get':'list'}),'/api/columbariums/?scope=active'),
        ('report_analytics',report_analytics_view,'/api/reports/analytics/?period=overall')]:
        request=factory.get(url); force_authenticate(request,user=profile.user)
        response=view(request)
        assert response.status_code==200,(label,response.status_code)
        print(json.dumps({'read_only_smoke':label,'http_status':response.status_code}))
