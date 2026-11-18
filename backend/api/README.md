# GraveTrak backend source map

Start with the office responsible for the feature:

| Looking for | Folder |
|---|---|
| Mayor's Office / CMO: review, decisions, assignment, appointments, archives | [offices/mayor/](offices/mayor/) |
| City Planning / CPDO: maps, sections, pathways, niches, layout, GIS validation | [offices/cpdo/](offices/cpdo/) |
| Cemetery Office: actual burial confirmation, records, maintenance, operations | [offices/cemetery/](offices/cemetery/) |
| Citizen/public: submissions, cancellation, requests, saved graves | [citizen/](citizen/) |
| Common accounts, permissions, notifications, workflow, reporting | [shared/](shared/) |

Each folder contains actual implementations and a README listing its files.
Office handlers and serializers are in that office's `views.py` and
`serializers.py`; feature modules such as `burial_records.py` can also contain
an endpoint and its serializers together.

| Shared project entry | Purpose |
|---|---|
| [models.py](models.py) | All 28 database models; the same records are used across offices |
| [urls.py](urls.py) | API registrations; existing public URL paths are preserved |
| [shared/applications.py](shared/applications.py) | Common application endpoint that combines the office and citizen actions |
| [shared/permissions.py](shared/permissions.py) | Existing role/capability rules |
| [tests/](tests/) | Automated backend tests across roles |
| [migrations/](migrations/) | Existing database schema history |
| [management/commands/](management/commands/) | Explicit maintenance commands |

For a Tagalog explanation, model list, and frontend-to-backend example, read the
[code guide](../../docs/CODE_GUIDE.md). The [organization report](../../docs/OFFICE_ORGANIZATION.md)
records the move and its verification.

Put new office-specific code in the appropriate folder. Put shared behavior in
`shared/` and regression tests in `tests/test_<feature>.py`. Use explicit imports,
for example `from api.offices.mayor.appointment_scheduler import AppointmentScheduler`.

From `backend/`, run `python -m pytest`. A selected file can be run with
`python -m pytest api/tests/test_burial_records.py`. Use the
[testing guide](../../docs/testing/README.md) for isolated PostgreSQL verification.
