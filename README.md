# GraveTrak

Cemetery management and geospatial mapping for Lucena City, built with React,
Vite, Django REST Framework, and PostgreSQL. Local SQLite development is also
supported by the backend settings.

- **Run a GitHub source checkout:** use the fresh-development setup below.
- **Run the private handoff with its existing records:** [START_HERE.md](START_HERE.md).
- **Find the models or explain a feature:** [docs/CODE_GUIDE.md](docs/CODE_GUIDE.md).
- **Browse source in VS Code:** open [GraveTrak.code-workspace](GraveTrak.code-workspace).

## Where things belong

```text
backend/api/
  offices/
    mayor/                Document review, approvals, assignment, appointments
      views.py            MayorApplicationActions, documents, interview endpoints
      serializers.py      Mayor-specific input/output
      ...                 Scheduling, assignment, archive, notification logs
    cpdo/                 Maps, sections, pathways, niches, GIS validation
      views.py
      serializers.py
      niche_layouts.py
      gis_validation.py
    cemetery/             Burial confirmation, records, maintenance, operations
      views.py
      serializers.py
      ...                 Burial records, maintenance, and staff reports
  citizen/                Application submission/cancellation, requests, saved graves
  shared/                 Accounts, permissions, workflows, notifications, reports
  models.py               Shared database models, fields, and relationships
  urls.py                 Existing API URL registrations
  tests/                  Automated regression tests across roles
  migrations/             Existing database schema history
  management/commands/    Explicit Django maintenance commands
backend/gravetrak_backend/ Django project settings and URLs
frontend/src/             React pages, office components, hooks, and utilities
frontend/public/          Static assets and service worker
docs/                     Guides, feature notes, and testing evidence
scripts/                  Maintenance, development, and verification utilities
team-tools/               Groupmate database setup support
```

Local uploads (`backend/media/`), database backups (`data-backup/`), installed
dependencies (`backend/venv/`, `.venv-tests/`, `frontend/node_modules/`), build
output, and archives are kept separate from source. The optional VS Code
workspace hides these folders and dated generated test reports from the Explorer
and search. They remain on disk; opening the folder normally shows them again.

`frontend/anothermap.json` is imported by the current map pages. The office
wrappers still use `LegacyAdminWorkspace.jsx`. Both are active source inputs.

## Run a GitHub source checkout

This repository contains source code, migrations, tests, map assets, and setup
references. Credentials, database backups, uploaded documents, installed
dependencies, and generated test reports stay outside Git. A fresh checkout
starts with an empty development database; it does not copy the existing local
or Supabase records.

Install Python 3.12 or newer and Node.js 22.13 or newer. In a PowerShell window
at the project root, create a separate local development database:

```powershell
cd backend
py -3 -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
$env:DJANGO_DEBUG = "1"
$env:DB_ENGINE = "sqlite"
.\venv\Scripts\python.exe manage.py migrate
.\venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

In another PowerShell window at the project root:

```powershell
cd frontend
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. Configure a PostgreSQL/Supabase connection separately
using the backend process variables described in [backend/README.md](backend/README.md)
and [backend/.env.example](backend/.env.example). Django does not automatically
load that example file. Use a verified migration/data-transfer plan when changing
an existing database.

## Start the private local handoff

Follow [START_HERE.md](START_HERE.md) for prerequisites and first-time setup.
After setup, run these from the project root in separate PowerShell windows:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\START-BACKEND.ps1
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\START-FRONTEND.ps1
```

Frontend: <http://127.0.0.1:5173>. Backend health: <http://127.0.0.1:8000/healthz/>.
Use the existing project accounts. The handoff guide explains how database
records and uploaded documents are preserved.

## Verify changes

From `backend/`, using a Python environment with `requirements-test.txt` installed:

```powershell
python -m pytest
```

The default pytest settings use an isolated in-memory database, memory file
storage, and disabled notification providers. For PostgreSQL verification and
reports, use the [testing guide](docs/testing/README.md).

From `frontend/`:

```powershell
npm test
npm run build
```

## Keeping the project readable

1. Start with the [code guide](docs/CODE_GUIDE.md) and follow the feature's UI,
   API call, URL registration, handler, and model.
2. Put backend tests in `backend/api/tests/test_<feature>.py`. Keep frontend
   utility tests beside their utility as `<feature>.test.js`.
3. Put feature notes in `docs/` and manual utilities in `scripts/`.
4. Keep office-specific code in the matching office folder and common logic in
   `shared/`. Update internal imports when moving files; preserve API URLs, Django
   app/model names, and database tables.

The current office layout and verification are documented in
[docs/OFFICE_ORGANIZATION.md](docs/OFFICE_ORGANIZATION.md). The earlier test-folder
cleanup is recorded in [docs/FILE_ORGANIZATION.md](docs/FILE_ORGANIZATION.md).

The verified removal of unused files and disposable output is recorded in
[docs/CLEANUP_REPORT.md](docs/CLEANUP_REPORT.md).
