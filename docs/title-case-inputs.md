Title Case is applied to selected human-readable fields on the server. Registration,
self-service profile editing, Mayor's Office user management, deceased/applicant
names and addresses, family composition, and legacy grave/niche occupant names use
the same policy in `backend/api/shared/title_case.py`. This changes stored text, not just CSS.

The registration, profile, managed-user and burial-application inputs also format
their value on blur. Typing and pasting work normally. The server applies the rule
even if the form is submitted without blurring or another client calls the API.

Lowercase or uppercase words become Title Case. Initials, Roman numeral suffixes,
known office acronyms, numeric address codes, punctuation, line breaks and deliberate
internal capitals such as `McDonald`/`DeLeon` are preserved. Existing `de la Cruz`
capitalization is retained. Users can enter correct internal capitalization;
the formatter cannot infer a legal spelling such as `McDonald` from `mcdonald`.
Frontend and backend share 31 example cases, including ñ and combining accents.

The explicit model/field allowlist excludes emails, usernames, passwords, phone
numbers, IDs, role/status values, section/pathway names, zone codes, map geometry,
notes, messages and historical audit/notification snapshots. Map names and aliases
are identifiers in this system, so their case is retained. No schema migration,
dependency or database-wide signal was added.

Existing data cleanup is separate from normal input handling. The local cleanup
script defaults to a read-only preview. Applying requires that preview, unchanged
source values and policy, a successful full PostgreSQL dump and an archive check.
Updates run in one transaction with row locks. Hashes verify every model row against
the exact expected result, including timestamps, IDs, credentials, relations,
permissions, histories and geometry. A mismatch rolls back the entire operation.
No save hooks or notifications run during this text-only cleanup.

The November 9 cleanup backup is in `data-backup/title-case-20261109214003`.
It contains original source files and hashes, the complete per-field before/after
preview, a full database dump and the verification report. Treat it as private
project data because it contains the original records.

To reverse only this cleanup on the same local database, from the repository root:

```powershell
.tmp/burial-workflow-python/python.exe -B scripts/normalize_title_case.py --backup-dir data-backup/title-case-20261109214003 --restore
```

Restore validates every changed field first. If a user has edited any of those
values since cleanup, it refuses the entire restore so that later edits cannot
be overwritten silently. It does not restore the whole database or undo unrelated
work. Source backups can be compared with current files before selectively reverting
the input formatting. Keep later changes when restoring a shared file.

Validation:

```powershell
node --test frontend/src/utils/shared/titleCase.test.js
.tmp/burial-workflow-python/python.exe -B .tmp/test-title-case.py
# In frontend:
npm run build
```

The backend suite runs on isolated SQLite memory with external connections blocked
and email/SMS disabled. It tests real register/login, profile, managed-user and
multipart application requests, nested family formatting, occupant restrictions,
read-only previews, exact rollback and stale-data protection.
