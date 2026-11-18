"""Back up and apply the additive individual-stack migration to local PostgreSQL."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
from datetime import datetime
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gravetrak_backend.settings')
import django
django.setup()
from django.conf import settings
from django.db import connection, transaction
from django.core.management import call_command
from api.models import ColumbariumSlot, BurialRecord, BurialPlot, BurialApplication, Notification, EmailOutbox
config=settings.DATABASES['default']
if connection.vendor!='postgresql' or config.get('HOST') not in ('localhost','127.0.0.1','::1'):
    raise SystemExit('Expected local PostgreSQL; no changes made.')
settings.BREVO_EMAIL_ENABLED=False
settings.PHILSMS_ENABLED=False
root=Path(__file__).resolve().parents[1]
out=root/'.tmp/individual-layout-rollout';out.mkdir(parents=True,exist_ok=True)
backup=out/('before-individual-layout-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'.dump')
env=os.environ.copy()
for name,key in [('PGHOST','HOST'),('PGPORT','PORT'),('PGUSER','USER'),('PGPASSWORD','PASSWORD'),('PGDATABASE','NAME')]:
    if config.get(key):env[name]=str(config[key])
subprocess.run(['C:/Program Files/PostgreSQL/17/bin/pg_dump.exe','--format=custom','--file',str(backup)],env=env,check=True,capture_output=True)
if backup.stat().st_size<1000:raise SystemExit('Backup did not complete.')
def digest(model,fields):
    rows=list(model.objects.order_by('pk').values(*fields))
    return {'count':len(rows),'sha256':hashlib.sha256(json.dumps(rows,default=str,sort_keys=True).encode()).hexdigest()}
def snapshot():
    return {
      'slots':digest(ColumbariumSlot,['id','section','cemetery_map','floor','col','status','name','maintenance_previous_status','maintenance_notes','updated_at']),
      'burials':digest(BurialRecord,['id','niche_id','verification','actual_burial_date','updated_at']),
      'plots':digest(BurialPlot,['id','plot_id','status','updated_at']),
      'applications':digest(BurialApplication,['id','status','burial_location','updated_at']),
      'notifications':Notification.objects.count(),'emails':EmailOutbox.objects.count(),
    }
with transaction.atomic():
    before=snapshot()
    call_command('migrate','api','0043',interactive=False,verbosity=1)
    after=snapshot()
    if before!=after:raise RuntimeError('Existing data changed; migration rolled back.')
print(json.dumps({'migration':'0043 applied','existing_data_unchanged':True,'backup':str(backup),'slots':after['slots']['count'],'notifications_added':after['notifications']-before['notifications'],'emails_added':after['emails']-before['emails']}))
