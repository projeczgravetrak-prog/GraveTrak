The Mayor's Office has read-only access to Burial Records. Cemetery Staff with
`manage_grave_status` can confirm an actual burial, verify occupancy and correct a
burial date. A Mayor/Super Admin account cannot perform those operations merely
by holding the same capability, an explicit permission override or is_superuser.

The shared page receives `readOnly={!isStaffRole}` from the workspace and defaults
to read-only if no prop is supplied. Mayor row actions say View details. The detail
view has no editing form or save action and displays status, actual burial date,
last verifier, recorded timestamp, remarks and verification history. Staff retains
the existing confirmation and correction forms. The Mayor guide, sidebar hint and
niche-to-burial link use review wording.

Backend read access is separate from confirmation permission. Existing Mayor and
Staff accounts with a burial-read/status capability can list and inspect records.
Confirmation and verification require both the normalized Cemetery Staff role and
the confirmation capability. The legacy application `mark-completed` endpoint uses
the same restriction. A guard inside `verify_burial` also protects direct callers
so an alternative view cannot bypass the office restriction.

Application approval, scheduling and burial-space assignment remain separate from
confirmation of an actual interment. Their existing Mayor workflows are retained.
Existing burial records, dates, attribution, audit history and role assignments
were not rewritten. No model/schema migration or live data update is needed.

Source backups and before/after hashes are in
`data-backup/burial-records-readonly-20261109223158`. Compare current hashes before
selectively restoring a shared file so that later changes are preserved. Restoring
old backend permissions would also restore the previous Mayor confirmation access.

Validation completed:

- 76 isolated backend tests for burial confirmation, historical verification,
  date correction, legacy completion, Mayor approvals/assignment, API roles and
  audit logs. The tests use SQLite memory and in-memory document storage, disable
  email/SMS, and block external connections.
- Real Token-authenticated tests assert Mayor list/detail/history access, reject
  all completion endpoints, reject capability/superuser override attempts, and
  verify that rejected requests do not change records, notifications or histories.
- Staff confirmation, date correction, normalized Staff roles and revoked Staff
  capabilities are covered. Non-Staff direct service calls are denied.
- Static UI checks cover both office bindings, six status/action states, four
  read-only detail scenarios, safe defaults, attribution/history and escaped notes.
- Frontend production build passed.

There was no available browser session for a live visual/modal interaction check.

```powershell
.tmp/burial-workflow-python/python.exe -B .tmp/test-burial-readonly.py
node .tmp/review-burial-readonly.cjs
# From frontend:
npm run build
```
