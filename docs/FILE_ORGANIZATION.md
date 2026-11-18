# File organization review - November 13, 2026

This records the earlier test-folder cleanup. The current office-based source
layout and its later verification are in [OFFICE_ORGANIZATION.md](OFFICE_ORGANIZATION.md).

This cleanup makes the existing source easier to find and explain while keeping
the application implementation at its current import paths.

## Changes

- Moved 42 automated backend test files into `backend/api/tests/`. The former
  `backend/api/tests.py` is now `backend/api/tests/test_core.py`.
- Adjusted relative test imports, the cloud-storage test class path, and the
  title-case test's repository-root lookup for the additional directory level.
- Set pytest discovery to `api/tests` and updated the focused burial test runner
  and current feature documentation to use the new paths.
- Replaced the root overview and the obsolete frontend README with descriptions
  of the actual Django/React application. Added navigation to the backend README.
- Added [CODE_GUIDE.md](CODE_GUIDE.md), including all 28 application models, the
  UI-to-API request flow, office folders, and a feature-to-file reference.
- Added [backend/api/README.md](../backend/api/README.md) as a short backend index.
- Added [GraveTrak.code-workspace](../GraveTrak.code-workspace). Its optional
  Explorer/search filters hide dependencies, local uploads/backups, build output,
  and dated generated test reports. These folders remain on disk.

The database models, API handlers, serializers, workflow code, migrations, React
components, and existing uploaded files retain their original locations and
implementation. In particular, `anothermap.json` and `LegacyAdminWorkspace.jsx`
are active inputs to the current frontend.

## Verification

| Check | Result |
|---|---|
| Full backend baseline, before cleanup | 452 passed on isolated in-memory SQLite |
| Full backend suite, after cleanup | 452 passed on disposable PostgreSQL 17; 97.43% statement coverage |
| Test relocation audit | All 42 files preserve their original test logic and assertions; only expected import/path changes |
| Pytest discovery after cleanup | Same 452 test identities as the baseline, accounting for relocated paths |
| Django unittest discovery | 420 unittest cases; pytest additionally collects 32 function/parameter cases |
| Django system check | No issues |
| Migration dry-run | No changes detected |
| Frontend utility tests | 283 passed |
| Frontend production build | Passed; large-chunk warning remains |
| Code guide | All 28 model classes documented; new source links checked |

The disposable PostgreSQL server stopped successfully after the tests. The
application's database was not used. The baseline and final PostgreSQL run each
have one existing cloud-storage socket-guard warning. The frontend build passes
with its existing large-chunk warning.

## Local evidence and rollback copies

This working folder did not contain a Git repository. Pre-cleanup copies of all
changed existing files were saved under
`.tmp/file-organization-2026-11-13/before/`. The adjacent `test-moves.json` records
the original and new test paths with SHA-256 hashes. The snapshot also retains
the prior READMEs, pytest configuration, focused runner, and edited feature notes.

Verification logs and reports are under `.tmp/file-organization-2026-11-13/`.
The baseline collection and SQLite output are `.tmp/organization-before-collection.txt`
and `.tmp/organization-before-pytest.txt`. These are local review artifacts and are
excluded from normal sharing under the existing handoff instructions.

Historical dated reports in `docs/testing/` retain their original evidence and
paths. The [testing guide](testing/README.md) explains how to adapt old commands
to the new `api/tests/` directory.

## Further refactoring

The large runtime files `views.py`, `serializers.py`, and
`LegacyAdminWorkspace.jsx` remain candidates for separate feature-by-feature
refactoring. The current change establishes a clear test directory and navigation
guide before changing those runtime dependencies. Keep each later extraction
small, preserve API/model identities, and rerun the existing regression checks.
