# Supabase schema update — 14 November 2026

**Result: committed and independently verified on the existing online project.**

| Item | Result |
| --- | --- |
| Supabase project reference | `enlxpsvbesltpquysgzv` |
| Online migration committed | 14 November 2026, 9:45:45 PM, Asia/Manila |
| Independent read-only audit | 14 November 2026, 9:46:36 PM, Asia/Manila |
| Application migration before | `0039_citizen_requests_and_cancellation` |
| Application migration after | `0047_operationsreport_archive` |
| Migrations applied | 8, all forward, none faked |
| Public tables | 33 → 39 |
| GraveTrak application tables | 22 → 28 |
| Public columns | 316 → 393 |
| Foreign-key relationships | 44 → 62 |
| Pending migrations after update | 0 |
| Differences against latest migration/model structure | 0 |
| Orphaned FK references / invalid indexes / unvalidated constraints | 0 / 0 / 0 |

## Backup and rehearsal

The complete `public` schema and its data were backed up before online changes.
Supabase-managed `auth`, `storage`, `realtime` and `vault` schemas were not modified.
No new Supabase project was created or restored over the existing project.

The private backup is retained inside this workspace at:

```text
.tmp/supabase-schema-rollout/20261114T133741Z/before-public.dump
```

Backup size: **462,895 bytes**. SHA-256:

```text
09df3a4bef9c9feb3d89814d568e236368a44d6e17e7a7791ec3acf3f34d7b57
```

The archive was listed successfully and restored successfully into an isolated
local PostgreSQL 17 cluster. The actual migrations and API view reads were
rehearsed against that restored data. All **107 selected regression tests** passed
against disposable PostgreSQL test data. Every temporary local server started
by the rehearsal was stopped afterwards. The private rollout folder is ignored
by Git and contains real data; it is not part of the documentation export.

The rehearsal exposed a PostgreSQL restriction when later DDL followed inserts
with deferred FK checks inside one transaction. The rollout executor now checks
deferred constraints after each migration while retaining one outer transaction.
No migration source file was changed. A precision difference in Supabase's
coordinate output (`extra_float_digits=0`) was also normalized for comparison
with the full-precision backup; no coordinates were edited.

## Applied changes and data preservation

Created tables:

- `api_maintenancereport`
- `api_burialrecord`
- `api_burialverificationevent`
- `api_nichelayoutevent`
- `api_officeauditevent`
- `api_mayorrecordarchive`

Existing niches gained `slot_index=1` and `custom_layout=false`, with their new
five-column uniqueness constraint. Operations reports gained nullable archive/
restore timestamps and user references plus an empty archive reason.

Migration `0042` added **30 historical burial verification records**. There were
**zero existing inventory status changes**. Before/after checks covered every
pre-existing row and column. Existing applications, users/password hashes/tokens,
document metadata, saved graves, layouts, reports, notifications and email/SMS
outbox rows were preserved. No existing report or application was archived.

Django added its expected 6 content types, 24 permissions and 8 migration-history
entries. The other five new application tables started empty. No document objects
were uploaded, downloaded or deleted. No notification worker was invoked.

For the online transaction, existing public tables were locked against concurrent
writes and compared with the rehearsed backup. Migration effects had to match
the successful rehearsal before commit. Checks included preservation of old
rows, new defaults, metadata additions, normalized new-record contents and all
deferred constraints. The final separate read-only audit verified the committed
39-table schema, all 62 FKs and an empty migration plan.

## API validation and deployment scope

Using the **latest local Django code connected to the online Supabase**, existing
authorized profiles successfully read these API views (response status 200):

- Burial records
- Maintenance requests
- Mayor record archives
- Operations reports
- Office audit logs

The GET checks did not modify records. They exercise Django view functions
against the updated live database; they do not claim that Render is serving this
same source version. **No frontend/backend source deployment was performed.**
The public Render URLs could not be inspected through the available web tool.

The existing access configuration remains relevant: all 39 public tables have RLS
disabled, and new tables inherited the project's existing Supabase API role
grants. Data API enablement cannot be verified from PostgreSQL metadata alone.
The existing deployment guide expects the Data API to be disabled because
GraveTrak's access control is in Django. No explicit privilege or RLS change was
included in this schema rollout. The legacy `admin` profile role was also retained.

## Updated documentation

Use [live-schema.dbml](live-schema.dbml) for the final physical database diagram.
The latest-code version now has the same structure, with additional model notes.
Both data dictionaries and diagram previews were regenerated after the commit.
The [schema audit](schema-audit.json) contains the independent verification;
[diagram validation](diagram-validation.json) records the parser checks.

Full private execution reports, migration logs and regression JUnit output are
retained beside the backup in `.tmp/supabase-schema-rollout/20261114T133741Z/`.
