# Project file cleanup - November 13, 2026

The project was audited for runtime imports, Django entry points, tests, assets,
startup scripts, and maintenance commands before removing files. The cleanup
removes unused code and disposable output while preserving application behavior.

## Removed unused files

| Group | Files | Reason |
|---|---:|---|
| Unused React components/styles | 7 | Not reachable from React startup, lazy imports, or the test suite; no active references |
| Old frontend prototypes | 2 | `frontend/newmap.html` and `frontend/script.js` are outside the current Vite entry/import graph |
| Ad hoc backend and temporary diagnostics | 9 | Four old backend-root scripts and five `scripts/temp/` files with fixed demo/test inputs; normal startup and automated tests do not use them |
| Old source `.bak` copies | 2 | Unreferenced files from the former `archive/` folder |
| Unused duplicate public icon aliases | 7 | Current HTML, manifest, service worker, and React components use other retained paths |
| **Total** | **27** | Originals are retained in a verified local rollback ZIP |

Removed React files were `AdminPanels.jsx`, `CPDONicheRecords.jsx`,
`GraveRecordsTable.jsx` and its stylesheet, and the unused shared `DataTable.jsx`,
`SearchBar.jsx`, and `StatusBadge.jsx` scaffolds. The active niche page remains
`admin/shared/NicheRecords.jsx`, including its existing shared CPDO stylesheet.

## Generated output

- Packed **974 historical browser/coverage files** into
  [historical-reports.zip](testing/historical-reports.zip). Text/XML results and
  Markdown summaries remain in their dated folders. Links to archived browser
  reports now point to the ZIP. Extract it into `docs/testing/` to reopen them.
- Removed **27 temporary PostgreSQL work folders**, including stopped test
  instances, a failed initialization, and the instance used for final verification.
- Removed disposable Python/pytest caches. In total, **25,906
  generated files** representing **1.41 GiB** were removed across cleanup
  and verification. Caches may regenerate when tools run; project filters keep
  them out of normal source browsing.

A pre-existing temporary PostgreSQL folder containing a running-server marker
was retained. The cleanup did not stop or delete that instance.

## Files retained deliberately

- All application models, migrations, office code, regression tests, and active
  frontend imports. The runtime graph still contains the same 181 frontend files.
- `routeGraph.js`, although outside the current browser import graph, because
  `migration.test.js` uses it for regression verification.
- `anothermap.json`, `LegacyAdminWorkspace.jsx`, map assets, and all current PWA
  icons, because they are used by the current application.
- The source logo and public favicon/logo, even though their contents match:
  React imports and public URLs require their respective paths.
- Existing uploads, database files/exports, environment configuration, and prior
  rollback snapshots. SQLite remains a supported local fallback.
- Installed `node_modules`, `backend/venv`, and `.venv-tests`. Removing these
  would prevent normal startup or verification until dependencies are reinstalled.
- `backend/staticfiles`, including DRF/admin styles, because local/deployed Django
  can serve these collected assets. They are generated third-party output rather
  than the group's backend implementation.

The backend audit accounts for **116 application/configuration/management/migration
modules** through explicit or Django-discovered entry points. No backend runtime
module was removed based merely on a lack of ordinary imports.

## Verification

| Check | Result |
|---|---|
| Full backend suite on disposable PostgreSQL 17 | 452 passed |
| Frontend utility and service-worker tests | 286 passed |
| Handoff utility tests with generated fixtures | 5 passed |
| Production frontend build | Passed |
| Built production JS/CSS assets | All 16 match the pre-cleanup build byte-for-byte |
| Current manifest/service-worker icons | All referenced icons exist |
| Django system check | No issues |
| Migration dry-run | No changes detected |
| API/model/migration contract | Same 262 URL entries, 28 models, 46 migration files, and 452 test identities |
| Protected file checksums | All 1,953 selected active source/data/configuration files unchanged |

The existing cloud-storage socket-guard warning and large frontend chunk warning
remain. The PostgreSQL runner used its own isolated database and confirmed that
its temporary server stopped successfully.

## Finding code and recovering files

The [code guide](CODE_GUIDE.md) remains the starting point. Project-local
`.vscode/settings.json` now applies the existing source-focused Explorer filters
when the folder is opened normally. The root `.ignore` excludes generated output,
installed dependencies, uploads, and backups from ordinary source searches.
These settings do not delete those preserved folders or affect the application.

Deleted source/artifacts can be recovered from
`.tmp/cleanup-2026-11-13/removed-source.zip`, which contains their original paths
relative to the project root. Each entry was checked against its SHA-256 hash
before deletion. The adjacent `removal-report.json` lists all removed files,
sizes, hashes, and generated folders. Changed documentation has pre-cleanup
copies under `.tmp/cleanup-2026-11-13/before/`.

Detailed PostgreSQL, frontend, build, import-graph, asset, and checksum evidence is
retained in `.tmp/cleanup-2026-11-13/`.
