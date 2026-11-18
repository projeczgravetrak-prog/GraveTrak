# GraveTrak automated backend testing

> Generated dated reports and `historical-reports.zip` are local verification
> artifacts excluded from GitHub. If you have the private archive, extract it into
> `docs/testing/` to open the original reports. Run the commands in this guide to
> generate fresh reports for a source checkout.

The existing Django/DRF tests run through pytest. Automated backend tests live in
`backend/api/tests/`; discovery is limited to that folder. The former `api/tests.py`
is now `api/tests/test_core.py`. Manual diagnostic scripts elsewhere in the project
are not collected.

The November 13 file cleanup moved test modules from `api/test_*.py` to
`api/tests/test_*.py`. When reusing commands in older dated reports, insert `tests/`
after `api/` (or use `api.tests.test_name` for a Django test label). Those dated
reports retain their original paths as historical evidence.

## Understanding `Miss` and `Missing`

These columns describe code coverage, independently of the pytest pass/fail result:

| Column | Meaning |
|---|---|
| `Stmts` | Executable Python statements included in coverage. |
| `Miss` | Statements that were not executed during this run. |
| `Cover` | Executed statements divided by total statements. |
| `Missing` | Source line numbers for the unexecuted statements, including ranges. |

For example, the November 11 baseline had **392 passing tests** and
`TOTAL 4512 217 95%`: 217 of 4,512 statements were unexecuted, giving 95.19%
coverage before the terminal rounded it. This does not mean 217 failed tests or
missing files. `20 files skipped due to complete coverage` means fully covered
files were hidden from the table; their statements still contribute to the total.

To address a gap, open that run's `coverage/index.html`, select a source file,
and examine the highlighted statements. Add a test for the real behavior or
failure case and assert its response and persisted state. If that test reveals
a defect, fix the application and rerun. Keep the coverage configuration the
same when comparing results. A run selecting only some test files will usually
have lower overall coverage than the full suite.

## Latest verification - November 13, 2026

The [unused-file cleanup](../CLEANUP_REPORT.md) passes **452 backend tests**,
**286 frontend/PWA tests**, five handoff utility tests, and the production build.
All 16 production JS/CSS assets match the pre-cleanup build. The API/model
contract is unchanged, and checksums confirm 1,953 selected active source, data,
and configuration files were preserved. Detailed local logs are under
`.tmp/cleanup-2026-11-13/`. Older browser reports are now in the archive linked
above; dated summaries and text/XML results remain.

## Earlier verification - office refactor, November 13, 2026

The [office backend refactor](../OFFICE_ORGANIZATION.md) passes all **452 tests**
on disposable PostgreSQL 17. The URL contract (262 entries), 28 registered model
definitions, 46 migration files, and 452 test identities match the pre-refactor
baseline. Django checks pass and the migration dry-run reports no changes.
The test server stopped successfully. One existing cloud-storage socket warning
remains. Full local evidence is under `.tmp/office-organization-2026-11-13/`.

Coverage is **97.48%**, with 116 unexecuted statements out of 4,608. The earlier
file cleanup below used 4,512 statements; the office split adds import/composition
statements, so the percentages have different denominators. Coverage exclusions
remain the same.

## Earlier verification - November 13, 2026

The [file organization cleanup](../FILE_ORGANIZATION.md) preserves all **452 test
identities** while moving the 42 backend test files into `backend/api/tests/`.
The complete suite passes on a disposable PostgreSQL 17 instance with **97.43%
statement coverage**, using the same coverage exclusions. The server stopped
successfully after verification. Django reports no issues and no model migration
changes. The frontend also passes **283 utility tests** and its production build.
The existing cloud-storage socket warning and frontend chunk-size warning remain.

Detailed local logs are retained under `.tmp/file-organization-2026-11-13/`, as
listed in the cleanup report. Run pytest for the complete suite; Django's unittest
runner collects the 420 unittest cases, while pytest also collects the remaining
32 function/parameter cases.

## Previous verification - November 11, 2026

The [coverage-gap review](2026-11-11-coverage-gaps/SUMMARY.md) passes the complete
PostgreSQL suite: **451 tests**, including **59 new regression cases**, with
**97.43% statement coverage**. Unexecuted statements decreased from **217 to 116**
using the same 4,512-statement denominator and unchanged coverage exclusions.
The tests cover submission validation, historical and ground-burial verification,
assignment guards, citizen-request permissions, ambiguous email outcomes, and
safe development seeding. The runner also explains the coverage columns after a
successful run. One existing cloud-storage socket-guard warning remains.

Open the [verified coverage report](historical-reports.zip)
to inspect the remaining highlighted source lines.

## Previous verification - November 10, 2026

The [API validation and protection changes](2026-11-10-view-api-validation/SUMMARY.md)
now pass the **complete PostgreSQL suite: 392 tests**, with **95.19% overall
statement coverage**. Coverage in `views.py` is **97.93%**, with missing statements
reduced from 104 to 19. Burial scheduling validates inputs and rolls back failed
operations; layout regeneration and niche renaming preserve protected records.
Fifty-three new API tests use generated fixture data. Full reports and rerun
commands are linked in the summary.

The earlier [expanded scenarios](2026-11-10-expanded-scenarios/SUMMARY.md),
[PostgreSQL fixes](2026-11-10-postgresql-fixes/SUMMARY.md), and
[notification test correction](2026-11-10-notification-test-fix/SUMMARY.md) are
included in this successful full run.

## Initial full PostgreSQL results - November 10, 2026

See [the verified test summary](2026-11-10/SUMMARY.md),
[the full HTML report](historical-reports.zip), and
[the coverage report](historical-reports.zip).

## Re-run on this computer

Use the prepared `.venv-tests` environment. From the project root in PowerShell:

```powershell
.\.venv-tests\Scripts\Activate.ps1
python scripts/run_pytest_isolated_postgres.py
```

If the environment is already active and the terminal is in `backend`, use
`python ..\scripts\run_pytest_isolated_postgres.py`.

This starts a new local PostgreSQL instance in a unique `.tmp` directory, uses a
random port and test-only password, runs pytest, and stops the instance. It does
not require database-creation privileges on the application's PostgreSQL account.
PostgreSQL 17 tools default to `C:/Program Files/PostgreSQL/17/bin`; use
`--pg-bin` if installed elsewhere. Each run gets a new dated report directory.
Nonzero exit status means the tests did not all pass.

To select an existing test file:

```powershell
python scripts/run_pytest_isolated_postgres.py api/tests/test_user_management.py
```

## Set up on a computer with a working Python environment

The project's `.python-version` requests Python 3.12. Create a dedicated test
environment using that interpreter, then install the testing requirements:

```powershell
py -3.12 -m venv .venv-tests
.\.venv-tests\Scripts\python.exe -m pip install -r backend/requirements-test.txt
.\.venv-tests\Scripts\python.exe scripts/run_pytest_isolated_postgres.py
```

For a quick SQLite-only run with a prepared environment:

```powershell
cd backend
$env:GRAVETRAK_TEST_DB_ENGINE = 'sqlite'
..\.venv-tests\Scripts\python.exe -m pytest -v
```

SQLite uses an in-memory database. Use PostgreSQL for final verification because
SQLite does not exercise the same row-locking behavior.

## Isolation and scope

`gravetrak_backend.pytest_settings` is used only for pytest. It selects a separate
database, disables real notification providers, uses memory-backed uploaded files,
and uses fast test-only password hashes. `pytest-socket` blocks Python socket
calls during tests. Provider behavior is tested through existing mocks; real
email/SMS delivery and live cloud storage are not verified by this suite.

The suite exercises backend/API behavior. React browser interactions, visual
layout, actual production records, load testing, and production deployment are
outside this run. Code coverage measures executed Python statements; it is not
a percentage of features proven correct. Tests, migrations, and the pytest-only
settings are excluded from the coverage denominator.

The November 10 runtime and package versions are recorded in
[`environment.json`](2026-11-10/environment.json) and
[`installed-packages.txt`](2026-11-10/installed-packages.txt).
