# Office backend organization - November 13, 2026

The backend now groups actual implementations by office. The former central
`api/views.py` and `api/serializers.py` were split into office and shared modules;
29 feature/helper modules moved to their owning folders. The API root retains
Django's model/configuration entry points, URL registration, tests, and migrations.

| Folder | Responsibilities |
|---|---|
| [offices/mayor/](../backend/api/offices/mayor/) | Review, approval/rejection, assignment, interviews, burial scheduling, archives, notification logs, application report details |
| [offices/cpdo/](../backend/api/offices/cpdo/) | Cemetery/section/pathway/plot/niche endpoints, layouts, GIS validation |
| [offices/cemetery/](../backend/api/offices/cemetery/) | Grave endpoints, actual burial confirmation, burial records, maintenance, operations statistics |
| [citizen/](../backend/api/citizen/) | Application submission, corrected documents, cancellation, citizen requests, saved graves |
| [shared/](../backend/api/shared/) | Accounts, common serializers, permissions, application transitions, notifications, audit, common reports |

Each folder has a README. The [code guide](CODE_GUIDE.md) explains where to start,
lists all 28 models, and follows an approval request through the actual files.

## Application endpoint composition

The existing `/api/burial-applications/` endpoint remains one shared viewset.
[shared/applications.py](../backend/api/shared/applications.py) combines
`MayorApplicationActions`, `CemeteryApplicationActions`, and
`CitizenApplicationActions`, whose methods are defined in their owning folders.
The common class retains the original queryset, serializer-selection, and
permission rules. Method bodies and action decorators were preserved.

All database model definitions remain in [models.py](../backend/api/models.py).
Office packages are Python packages within the same Django app `api`, so they
do not introduce new app labels or database tables. URL registrations remain in
[urls.py](../backend/api/urls.py), with imports updated to the new modules.

Production imports, Django middleware configuration, management commands,
regression-test imports and patch targets, helper scripts, and current source
references were updated. The title-case maintenance script also follows the
new location of its policy file. Historical dated test reports retain their
original paths as evidence of those earlier runs.

## Verification

| Check | Result |
|---|---|
| Public URL contract, including action mappings | All 262 entries unchanged |
| Registered model tables, fields, relationships, and options | All 28 model definitions unchanged |
| Database migration files | All 46 files unchanged |
| Test discovery | Same 452 test identities |
| Extracted classes/functions | 50 definitions retain their bodies; application methods retain their bodies and decorators after extraction into mixins |
| Relocated feature/helper modules | All 29 retain their code bodies apart from import-path updates |
| Full PostgreSQL regression suite | 452 passed, one pre-existing cloud-storage socket-guard warning |
| Django system check | No issues |
| Migration dry-run | No changes detected |

Tests used a disposable local PostgreSQL 17 instance, which stopped successfully
after the run. The application database was not used. The frontend runtime logic
was not changed; only its title-case source-location comment was updated.

Coverage is 97.48% (4,492 of 4,608 statements). The 116 unexecuted statements match
the earlier run; the denominator increased because splitting modules adds import
and composition statements. Coverage exclusions were retained.

## Evidence and rollback snapshot

Pre-refactor Python source and changed documentation were copied to
`.tmp/office-organization-2026-11-13/before/`. The review directory also contains:

- `module-moves.json`: old and new module paths for the 29 relocated modules.
- `contract-before.json`: the pre-refactor URL/model/test/migration inventory.
- `contract-verification.json`: the comparison and extraction audit results.
- `postgresql/`: pytest, coverage, and environment reports.
- `postgresql-run.txt`: the runner output and successful temporary-server shutdown.

The review artifacts are local and follow the existing `.tmp` exclusion rules.
For future work, add office-specific code to its office folder, common behavior
to `shared/`, and regression tests to `api/tests/`.
