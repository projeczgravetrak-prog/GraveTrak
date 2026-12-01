# GraveTrak groupmates handoff — 9 November 2026

> This guide requires the private handoff package containing its database backup
> and uploaded documents. Those files are excluded from GitHub. For a source
> checkout, follow [Run a GitHub source checkout](README.md#run-a-github-source-checkout).

For finding and explaining the source code, start with [CODE_GUIDE.md](docs/CODE_GUIDE.md).
The current folder overview is in [README.md](README.md). Open
`GraveTrak.code-workspace` in VS Code for a view that hides installed dependencies,
generated reports, and local data from the Explorer.

This package includes the current source code, a fresh export of the existing local
PostgreSQL records, and all local uploaded files. Extract the ZIP completely before
running anything. A short location such as `C:\Projects\GraveTrak` is recommended.

## Install once on each computer

- Python 3.12, including the Windows `py` launcher and pip.
- Node.js 22 with npm.
- PostgreSQL 17 or newer, including its server and command line tools. Remember
  the local `postgres` user password chosen during installation. Keep the service running.
- Internet access for dependency installation and online map tiles/fonts.

This working folder keeps its installed dependencies so it can still run on the
owner's computer. When making a source ZIP, omit `node_modules`, `venv`, and `.tmp`.
Setup recreates the dependencies for each groupmate; copying the original venv
would not work because it points to a Python installation on another computer.

## First setup (Windows PowerShell)

Open PowerShell in the EXTRACTED folder containing this file, then run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\SETUP-WINDOWS.ps1
```

Enter **your own local PostgreSQL password** when prompted. This creates a NEW local
database named `gravetrak_groupmates_20261109`, restores the existing records, checks
every table count, and checks Django/migrations. It refuses to overwrite an existing
database. Do not run `seed_demo_data`; this package already has the original records.

If your PostgreSQL user, port, or installation location is different:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\SETUP-WINDOWS.ps1 -DatabaseUser postgres -DatabasePort 5432 -PostgresBin "C:\Program Files\PostgreSQL\17\bin"
```

The selected PostgreSQL user needs permission to create a database. Use a different
new name starting with `gravetrak_groupmates` via `-DatabaseName` if the default name
already exists. For normal use after a successful setup, use the start scripts below.

## Use the shared team database

The shared GraveTrak Supabase project now contains the merged records and documents.
Each team member must configure their own computer to use that same project; an old
local PostgreSQL copy does not synchronize by itself. From the project folder, run
these once on each computer:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\configure-supabase-demo.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\configure-supabase-storage.ps1
```

Use the existing project's Connect > Session pooler database settings and its
Storage > S3 endpoint, region, and private-bucket access key. Ask the project owner
for the database password and an individually issued S3 key pair through a private
channel. Enter secrets only in the local prompts. The settings are saved under
`.tmp/supabase-demo`; do not send that folder or add it to a source ZIP.

After both settings are saved, `START-BACKEND.ps1` uses shared Supabase by default.
To deliberately work with an independent offline database, run
`START-BACKEND.ps1 -LocalDatabase`; those local changes will not sync to the team.

## Start the system (two PowerShell windows)

Window 1, from this folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\START-BACKEND.ps1
```

Enter your local PostgreSQL password. Keep the window open.

Window 2, from this folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\START-FRONTEND.ps1
```

Open **http://127.0.0.1:5173**. The backend health check is
**http://127.0.0.1:8000/healthz/**. Stop each server with Ctrl+C.

Use your existing project accounts and passwords; the database export preserves
them. Ask the project owner privately for the login you normally use. Generic demo
credentials in older README files may not match this database. If necessary, create
a new administrator from the backend terminal with the same local DB_* environment
settings and `venv\Scripts\python.exe manage.py createsuperuser`.

## Data and optional services

- Uploaded documents are already under `backend/media/`, at their original paths.
- The original PostgreSQL archive is `data-backup/database.dump`. The restore list
  skips the existing `public` schema so the archive can restore into a new database.
- `PACKAGE_MANIFEST.json` records the original verified handoff's table counts,
  file hashes, and date. The setup script uses its database backup checksum and
  table counts. It is not an inventory of this entire working folder after cleanup.
- Backend database settings are process variables. `.env.example` is documentation;
  simply copying it to `.env` does not load database settings. The start script sets
  the local database environment and prompts for the password on every launch.
- Each groupmate gets an independent local copy. Changes do not sync between PCs.
- Email/SMS sending is disabled by the normal start script. Before sharing a ZIP,
  exclude real API keys and private cloud connection settings. To test actual sending, obtain credentials
  privately, create `backend/.env.email` / `backend/.env.sms` from their examples,
  and start the backend with `START-BACKEND.ps1 -EnableNotifications`. Review queued
  notifications before explicitly running any email/SMS worker. Verification emails
  and real SMS delivery need those provider credentials and internet access.
- This archive contains existing personal records, uploaded documents, password
  hashes, and authentication data. Share only with your intended groupmates.

## Making your own ZIP

Disposable Chrome test profiles and duplicate generated ZIPs have been removed.
The working folder still retains dependencies, private configuration, database
backups, and small review files needed for local work.

When sharing a source ZIP, omit `.tmp`, `frontend/node_modules`, `backend/venv`,
`__pycache__`, `frontend/dist`, `backend/staticfiles`, the old `backend/db.sqlite3`,
and real `.env` files such as `backend/.env.sms`, `backend/.env.email`, and
`frontend/.env`. Keep the `.env.*.example` / `.env.example` templates.

Include Python source and migrations, frontend source/assets, dependency lists and
lockfile, `data-backup`, `team-tools`, `PACKAGE_MANIFEST.json`, and the setup/start
scripts. Include `backend/media` to retain existing uploads. The `data-backup`
directory is essential: PostgreSQL data is stored outside this project folder,
so zipping source code alone does not capture the existing database records.

If a later migration changes the schema, back up this local database before running
`manage.py migrate`. This handoff already includes the migrations needed by its backup.
