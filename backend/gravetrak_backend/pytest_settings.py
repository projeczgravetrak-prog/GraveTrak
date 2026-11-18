"""Isolated settings used only by pytest; never use these to serve the app."""
import os
import uuid

from django.core.exceptions import ImproperlyConfigured


test_engine = os.environ.get('GRAVETRAK_TEST_DB_ENGINE', 'sqlite').strip().lower()
if test_engine not in ('sqlite', 'postgresql'):
    raise ImproperlyConfigured('GRAVETRAK_TEST_DB_ENGINE must be sqlite or postgresql.')
if test_engine == 'postgresql':
    if os.environ.get('DB_HOST', '127.0.0.1') not in ('127.0.0.1', 'localhost', '::1'):
        raise ImproperlyConfigured('Pytest is restricted to local PostgreSQL.')
    if not os.environ.get('DB_USER') or not os.environ.get('DB_PASSWORD'):
        raise ImproperlyConfigured('Set local DB_USER and DB_PASSWORD before PostgreSQL tests.')

# Override private local provider configuration before loading application settings.
# No application database is selected, including during test collection.
os.environ.update(
    DB_ENGINE=test_engine,
    DB_NAME='gravetrak_pytest',
    DB_HOST='127.0.0.1',
    RENDER='false',
    DJANGO_DEBUG='0',
    DJANGO_SECRET_KEY='gravetrak-pytest-only-key-never-use-for-deployment',
    DJANGO_MEDIA_STORAGE='filesystem',
    BREVO_EMAIL_ENABLED='0',
    BREVO_API_KEY='',
    PHILSMS_ENABLED='0',
    PHILSMS_API_TOKEN='',
    UNISMS_ENABLED='0',
    UNISMS_SECRET_KEY='',
)
os.environ.pop('DB_SSLMODE', None)

from .settings import *  # noqa: F403,E402

if test_engine == 'sqlite':
    DATABASES = {  # noqa: F405
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': ':memory:',
            'TEST': {'NAME': ':memory:'},
        }
    }
else:
    DATABASES['default'].update(  # noqa: F405
        CONN_MAX_AGE=0,
        TEST={'NAME': 'test_gravetrak_pytest_' + uuid.uuid4().hex[:12]},
    )

ALLOWED_HOSTS = ['testserver', '127.0.0.1', 'localhost']
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
}
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
# Fast hashes keep fixture-user creation inexpensive; production settings are untouched.
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
