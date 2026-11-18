# GraveTrak database schema and ERD reference

Verified against the configured Supabase database on **14 November 2026, 9:46 PM
(Asia/Manila)**. The audit used a PostgreSQL read-only, repeatable-read transaction.
Only schema metadata, aggregate counts and migration history were exported.

## Main finding

**The saved Supabase snapshot contains migrations through `0047`.**
Migrations `0040` through `0047` were applied to the existing project
`enlxpsvbesltpquysgzv` at 9:45 PM after a verified backup and local rehearsal.
At that audit there were **zero pending migrations**. No new Supabase project was created.
See the [migration verification report](migration-2026-11-14.md).

On **15 November 2026**, `0048_death_certificate_cause_review` added a document
file-version field and a separate cause-of-death review table. It was tested and
applied to the configured **local PostgreSQL** database after a backup, with all
original business-table columns preserved. Latest-code metadata below was
regenerated offline against the saved 14 November Supabase snapshot. This task
did not connect to or migrate hosted Supabase. Relative to that snapshot, `0048`
is pending. See [cause-of-death review](../cause-of-death-review.md).

| Scope | Verified live Supabase | Latest local migration state |
| --- | ---: | ---: |
| GraveTrak application tables (`api_*`) | 28 | 29 |
| Django/framework tables | 11 | 11 |
| Total `public` tables | 39 | 40 |
| Columns | 393 | 406 |
| Foreign-key relationships | 62 | 64 |

The live table/column types, nullability and primary/unique/foreign keys match
the migration state recorded in Supabase. The latest local models also match
the latest local migration state: no additional model migration was detected.
These checks do not compare normalized expressions for all CHECK constraints
or partial indexes; the exact live definitions are included in the dictionary.

## Which file to use for your documentation

- **Documenting the system currently running on Supabase:** use
  [live-schema.dbml](live-schema.dbml).
- **Documenting the latest system in this source folder:** use
  [latest-code-schema.dbml](latest-code-schema.dbml), which includes ORM defaults,
  choices and deletion behavior in notes. It includes the new cause-of-death review.

For your final physical database diagram, **use `live-schema.dbml`**. This confirms
database structure; it does not establish which frontend/backend source version
is deployed to Render.

Paste the chosen file into the DBML editor in [dbdiagram](https://dbdiagram.io).
The files include every `public` table, column, PostgreSQL type, nullable field,
primary key, unique key and foreign-key relationship. CHECK constraints and
conditional uniqueness are retained in notes. This is diagram source, not a
complete SQL deployment script. DBML relationship syntax follows the
[official DBML reference](https://dbml.dbdiagram.io/docs/).

Additional files:

| File | Use |
| --- | --- |
| [live-data-dictionary.md](live-data-dictionary.md) | Exact live columns, defaults, constraints, indexes and table row counts |
| [latest-code-data-dictionary.md](latest-code-data-dictionary.md) | Latest migration-state columns, model choices and ORM behavior |
| [live-overview.mmd](live-overview.mmd) | Mermaid overview of the core live entities and their keys |
| [latest-code-overview.mmd](latest-code-overview.mmd) | Mermaid overview of the latest core entities and their keys |
| [schema-audit.json](schema-audit.json) | Machine-readable snapshot, comparison results and aggregate counts |
| [live-overview.svg](live-overview.svg) / [PNG](live-overview.png) | Rendered core live diagram for viewing or inserting into documentation |
| [latest-code-overview.svg](latest-code-overview.svg) / [PNG](latest-code-overview.png) | Rendered latest-code diagram, including cause-of-death review |
| [diagram-validation.json](diagram-validation.json) | DBML parser validation against the exported table/column/key metadata |

The rendered overviews deliberately show selected core entities and links. Use
the DBML file for the complete physical schema, including supporting tables.
Mermaid sources include a broader set of account actor relationships than the
rendered Graphviz overviews.

## Update applied on 14 November 2026

All eight migrations below were rehearsed on a restored copy of the real backup,
then applied online inside one transaction with data-preservation checks.

| Migration | Main change |
| --- | --- |
| `0040_maintenance_reports` | Adds maintenance reports, location/user links and a conditional unique constraint for active reports |
| `0041_burialrecord_alter_burialplot_status_and_more` | Adds burial records, burial verification events, location constraints and updated status choices |
| `0042_existing_occupancy_review` | Data migration: creates review records for existing inventory/application assignments and can update inventory status |
| `0043_individual_niche_layout` | Adds niche slot indexes, custom layout flags, revised niche uniqueness and layout events |
| `0044_office_audit_events` | Adds server-side office audit events |
| `0045_mayor_record_archive` | Adds Mayor archive records linked to an application or transfer request |
| `0046_burialrecord_deceased_gender` | Adds deceased gender to burial records |
| `0047_operationsreport_archive` | Adds report archive/restore metadata and user references |

Six tables were added to the existing online Supabase:

- `api_maintenancereport`
- `api_burialrecord`
- `api_burialverificationevent`
- `api_nichelayoutevent`
- `api_officeauditevent`
- `api_mayorrecordarchive`

Changes applied to existing tables:

- `api_columbariumslot`: adds `slot_index` and `custom_layout`; changes uniqueness
  from `(section, floor, col, cemetery_map)` to
  `(section, floor, col, cemetery_map, slot_index)`.
- `api_operationsreport`: adds `archived_at`, `archived_by_id`, `archive_reason`,
  `restored_at` and `restored_by_id`; the two new user IDs reference `auth_user.id`.

Migration `0042` created **30 historical burial verification records**. Existing
inventory statuses, applications, users, document metadata, notifications and
outbox messages were preserved. Standard Django metadata gained 6 content types,
24 permissions and 8 migration-history entries. All 107 selected PostgreSQL
regression tests passed. The final audit found no schema differences or pending
migrations. No frontend/backend source deployment was performed by this rollout.

## Live data checks

| Item | Observed count/result |
| --- | ---: |
| Cemeteries | 2 |
| Cemetery sections | 43 |
| Pathways | 8 |
| Ground burial plots | 3,559 |
| Columbarium niches | 16,450 |
| Burial applications | 42 |
| Burial verification records | 30 |
| Uploaded-document metadata records | 221 |
| Interview schedules | 17 |
| Django user accounts | 20 |
| User profiles | 18 |
| Foreign-key relationships checked | 62 |
| Orphaned foreign-key references found | 0 |
| Unvalidated constraints found | 0 |
| Invalid indexes found | 0 |

All ground plots currently have `available` status. Niches contain 16,420
`available` and 30 `occupied` entries. Application statuses are 23
`pending_review`, 10 `slot_assigned`, 7 `for_interview`, 1 `action_required` and
1 `documents_complete`. These are stored statuses at the audit snapshot,
not an independent confirmation of physical cemetery occupancy.

One profile stores the legacy role value `admin`; the latest model's choices are
`mayor`, `planning`, `staff` and `user`. The current role aliases do not map
`admin`. This should be reviewed separately from diagram generation; no account
or role was changed. Two users have no profile, which the schema permits.

## Diagram interpretation notes

- Accounts are Django's **`public.auth_user`**, not Supabase's `auth.users`.
  No foreign key from GraveTrak to `auth.users` was found in this snapshot.
- `api_application` and `api_burialapplication` are different physical tables.
  Both remain in the full diagram. The former has 4 records; the latter has 42.
- `api_grave` exists but currently contains no records. An empty table still
  belongs in the physical schema diagram.
- `api_columbariumslot.section` and `cemetery_map` are text identifiers, not
  foreign keys to cemetery sections/cemeteries. Do not invent FK lines for them.
- `api_savedgrave.grave_id` is a text identifier with a JSON details snapshot;
  it does not have a physical FK to the plot, niche or grave tables.
- Ground plots have actual cemetery/section FKs, along with legacy text fields.
- GeoJSON, report snapshots, preferences, permissions and event snapshots use
  JSONB columns. They are not separate relational tables in this schema.
- Uploaded document contents are outside the application tables. The DB stores
  file metadata and object keys; this audit did not download storage objects or
  verify that every document object is present.
- Nullable unique FKs represent optional one-to-one links. A user can have zero
  or one profile; each stored profile must reference one user.
- Django `choices` remain strings with application validation, not PostgreSQL
  enum types. ORM defaults are not SQL defaults.
- Django `on_delete=CASCADE`, `PROTECT` and `SET_NULL` describe ORM behavior.
  The live physical foreign keys use PostgreSQL `ON DELETE NO ACTION`, with
  deferrable checks; do not label the physical ERD with ORM cascade actions.
- Latest-code dictionaries use descriptive labels for implicit key/check/index
  names. Exact deployed names are available only in the live dictionary.
- Supabase-managed `auth`, `storage`, `realtime` and `vault` schemas are recorded
  by table count in the JSON audit but excluded from the GraveTrak ERD.

## Observed access configuration

None of the 39 `public` tables has row-level security enabled or a public-schema
RLS policy. Both Supabase API roles, `anon` and `authenticated`, have table
privileges, including SELECT/INSERT/UPDATE/DELETE. PostgreSQL metadata alone does
not establish whether the project's Data API is enabled or externally exposed.
The existing [deployment guide](../render-supabase-setup.md) expects the Data API
to be disabled because GraveTrak uses Django permissions. Confirm that dashboard
setting when reviewing deployment access. The six new tables inherited the
project's existing default grants. No explicit grants or RLS policies were
changed as part of the migration.

## Refreshing the files

Use a working Python environment with the project's backend requirements. From
the repository root:

```powershell
python scripts/export_database_schema.py
```

The default connection file is the existing private
`.tmp/supabase-demo/connection-private.json`. The exporter sets a read-only
transaction and never calls `migrate`, seed commands or notification workers.
It generates the data dictionaries, DBML files, Mermaid sources and JSON audit.
This explanatory README is maintained separately.

To regenerate from the saved snapshot without contacting Supabase:

```powershell
python scripts/export_database_schema.py --from-audit docs/database/schema-audit.json
```

Optional preview/validation tools are installed only under the ignored `.tmp`
folder. To validate both DBML files and regenerate SVG/PNG previews:

```powershell
npm install --prefix .tmp/schema-tools --ignore-scripts --no-audit --no-fund @dbml/core @viz-js/viz @resvg/resvg-js
node scripts/render_database_schema.cjs
```

The DBML parser check verified all 393 live columns and 393 latest-code columns,
including PostgreSQL types, nullability, primary/single-column unique keys and
all 62 FK endpoints and cardinalities in each file. Both files passed.

Re-run the live audit after future schema changes so the documentation continues
to reflect the online database.
