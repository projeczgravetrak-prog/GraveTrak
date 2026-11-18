# Office audit logs

Settings audit logs are separated by the actor's office:

| Stored role | Office whose logs it can read/export |
| --- | --- |
| `planning` | CPDO |
| `mayor` | Mayor's Office |
| `staff` | Cemetery Office |

Each office can see colleagues' events from that office, including work covering
both cemeteries. The Mayor's Office Settings audit view has no cross-office
override. Citizens and anonymous requests cannot read or export office events.

## Storage and access

Migration `0044_office_audit_events` adds an independent `OfficeAuditEvent` table.
`OfficeAuditMiddleware` records successful business API mutations using the
authenticated actor and the actor's office before the view runs. It records the
resource/action and target ID, without copying request bodies, passwords, tokens
or document contents. Log export is also recorded. Office membership is a
snapshot: changing an account's role does not move its historical activity.

`GET /api/office-audit-logs/` returns 25 events per page. Both this endpoint and
`GET /api/office-audit-logs/export/` derive the office from the authenticated
account, and reject requests for another office. There are no client endpoints
to create, edit or delete audit records. Responses are private and non-cacheable.
CSV exports use Manila time and escape spreadsheet formula prefixes.

CPDO and Mayor settings use the same scoped modal. Cemetery staff access it from
the Account section of their Settings. The modal resets on account/role changes,
checks the response's office, and supports loading/error/empty states, pagination,
refresh and scoped CSV download. Master CSV exports also obtain their audit
section from the scoped backend export, without a browser-storage fallback.

## Existing browser history

The old `gravetrak_audit_logs` browser entry is preserved. Its records have no
reliable office ID; they are not automatically imported or attributed by actor
name. The new office views show newly recorded server activity. Browser-only
draft/local-cache operations are not asserted to be persisted server mutations.
The existing application status-history records remain independent and unchanged.

## Validation and local rollout

Backend tests cover all three offices, colleague visibility, cross-office list
and export denial, invalid/citizen authentication, read-only audit endpoints,
pagination, CSV safety, real business mutations and role-change attribution.
Frontend tests reject stale or mixed-office responses. The production build
checks the modal and staff/CPDO/Mayor integrations.

The local migration was applied by `scripts/apply_office_audit.py` after a full
PostgreSQL backup. Checksums confirmed that all existing business records were
unchanged. The backup and report are in
`data-backup/office-audit-20261109205952/`.

On another installation, run the normal `python manage.py migrate` deployment
step before using the updated frontend. No legacy browser history is imported.
