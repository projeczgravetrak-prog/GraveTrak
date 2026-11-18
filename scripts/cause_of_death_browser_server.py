"""Synthetic certificate-review fixtures in a disposable database; no user data or messages."""
import json
import os
from pathlib import Path
import tempfile

os.environ['DJANGO_SETTINGS_MODULE'] = 'gravetrak_backend.pytest_settings'
os.environ['GRAVETRAK_TEST_DB_ENGINE'] = 'sqlite'
from django.conf import settings

root = Path(__file__).resolve().parents[1]
output = root / '.tmp/cause-of-death-review'
output.mkdir(parents=True, exist_ok=True)
fixture = Path(tempfile.mkdtemp(dir=output))
settings.DATABASES['default']['NAME'] = fixture / 'fixture.sqlite3'
settings.STORAGES['default'] = {'BACKEND': 'django.core.files.storage.FileSystemStorage'}
settings.MEDIA_ROOT = fixture / 'media'
import django
django.setup()
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.utils import timezone
from rest_framework.authtoken.models import Token
from api.models import BurialApplication, BurialDocument, DeathCertificateReview, UserProfile


def text_pdf(lines):
    content = 'BT /F1 18 Tf 70 740 Td ' + ' 0 -32 Td '.join('(' + line + ') Tj' for line in lines) + ' ET'
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        f'<< /Length {len(content)} >>\nstream\n{content}\nendstream'.encode()]
    data = b'%PDF-1.4\n'
    offsets = [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(data))
        data += f'{number} 0 obj\n'.encode() + obj + b'\nendobj\n'
    xref = len(data)
    data += f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode()
    data += b''.join(f'{offset:010d} 00000 n \n'.encode() for offset in offsets[1:])
    return data + f'trailer\n<< /Root 1 0 R /Size {len(objects) + 1} >>\nstartxref\n{xref}\n%%EOF'.encode()


call_command('migrate', verbosity=0, interactive=False)
mayor = get_user_model().objects.create_user('cause-review@example.test', first_name='Fictional', last_name='Reviewer')
UserProfile.objects.create(user=mayor, role='mayor')
owner = get_user_model().objects.create_user('cause-owner@example.test')
UserProfile.objects.create(user=owner, role='user')
apps = {}
names = ['PDF', 'MANUAL', 'IMAGE', 'SCANNED', 'RETRY']
diagnostic_file = os.environ.get('GRAVETRAK_CERTIFICATE_DIAGNOSTIC')
diagnostic_cases = json.loads(os.environ.get('GRAVETRAK_CERTIFICATE_CASES', '[]'))
if not diagnostic_cases and diagnostic_file:
    diagnostic_cases = [{'file': diagnostic_file, 'expected': os.environ['GRAVETRAK_CERTIFICATE_EXPECTED'], 'previous_failure': True}]
diagnostics = {f'CURRENT{index + 1}': item for index, item in enumerate(diagnostic_cases)}
names.extend(diagnostics)
for name in names:
    app = BurialApplication.objects.create(application_id='CAUSE-' + name, deceased_name='Fictional ' + name + ' Person',
        deceased_date_of_birth='1950-01-01', deceased_date_of_death=timezone.localdate(),
        deceased_gender='M', applicant_name='Fictional Applicant', submitted_by=owner)
    for kind in BurialDocument.required_document_types():
        body = text_pdf(['CERTIFICATE OF DEATH', 'Fictional Person', 'Underlying cause: Diabetes mellitus'])
        filename, mime = kind + '.pdf', 'application/pdf'
        if name == 'MANUAL' and kind == 'death_certificate':
            body, filename, mime = b'EXAMPLE - not a decodable image', 'example.png', 'image/png'
        if name in diagnostics and kind == 'death_certificate':
            diagnostic_path = Path(diagnostics[name]['file'])
            extension = diagnostic_path.suffix.lower()
            mime = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.pdf': 'application/pdf'}[extension]
            body, filename = diagnostic_path.read_bytes(), 'local-certificate' + extension
        document = BurialDocument.objects.create(application=app, document_type=kind,
            document_file=SimpleUploadedFile(filename, body, content_type=mime))
        if (name == 'RETRY' or diagnostics.get(name, {}).get('previous_failure')) and kind == 'death_certificate':
            DeathCertificateReview.objects.create(document=document, document_version=document.file_version,
                scan_status='unreadable', scan_message='Previous scan could not detect an underlying cause.')
    apps[name] = app.pk
print(json.dumps({'ready': True, 'token': Token.objects.create(user=mayor).key, 'apps': apps,
    'diagnostics': [{'name': name, 'expected': item['expected'], 'resubmit_to_first': bool(item.get('resubmit_to_first'))}
        for name, item in diagnostics.items()]}), flush=True)
call_command('runserver', '127.0.0.1:8019', use_reloader=False, verbosity=0)
