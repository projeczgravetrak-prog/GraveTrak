# Burial confirmation and occupancy verification

Implemented locally on 6 November 2026. The local PostgreSQL migration is applied; hosted deployments still need the updated source and `python manage.py migrate`.

## Staff workflow

Open **Cemetery Staff → Burial Confirmation** (also accessible from the staff overview).

- **Awaiting burial:** new approvals reserve their selected location. After actual interment, select **Confirm burial**, enter the actual burial date and optional remarks, then save. The application becomes completed and the space becomes occupied. The system stores the recording timestamp and staff identity separately from the actual date.
- **Needs verification:** check existing occupied entries against the cemetery register or staff records. Choose already buried (known date or explicitly unknown date), assigned only, or unable to verify. Record the source/reason. An unknown/unverified occupancy stays unavailable; verification never silently frees a slot.
- **Burial confirmed:** review the verification history or correct a date with a reason. A confirmed burial cannot be changed back to reserved or unknown through this form. Date corrections preserve the original recorded cemetery/location after a transfer.

The Mayor's Office has the same **Burial Records** page. Verification permissions follow `manage_grave_status`; citizens and CPDO defaults cannot verify.

The initial local rollout created **27 pending verification records**, including **10 linked applications**, without changing any existing application/slot status, occupant name, burial date, or notification. The remaining records can be verified without inventing applications. Existing occupants have not been automatically declared buried or reserved.

## Notifications

| Event | Notification behavior |
| --- | --- |
| New final approval and assignment | Approval email says **Approved & Assigned — Awaiting Burial** and explains that the space is reserved |
| Staff confirms an actual burial for a linked application | One **Burial Completed** in-app notification and email-outbox entry containing the actual burial date |
| Historical verification or later date correction | No new applicant notification |
| Unlinked historical occupant | No applicant account is invented or contacted |
| Migration | No notification, email, or SMS |

Email delivery continues through the existing worker, verified-address checks, and account preferences. A queued notification is not a guarantee that an email was delivered. Existing queued/sent messages are not rewritten. No real email was sent during implementation or testing. Completion currently uses in-app/email; approval retains the existing SMS preference handling.

## Reports and safeguards

- Assigned applications no longer appear in both assigned and completed groups.
- Dashboard cards distinguish available, awaiting burial, confirmed occupied, and unverified occupancy.
- Monthly burial totals use confirmed actual dates, including dated historical records; unknown dates are excluded.
- Generic slot edits/deletion cannot clear a protected burial record. Verify old occupancy before transferring it. Transfers preserve the burial event and audit the new location.
- Maintenance restores the prior reserved/occupied state.
- Future dates, dates before a linked deceased person's death date, stale edits, and unauthorized requests are rejected. Repeat confirmation does not create duplicate completion notifications.
- Old generated operations-report snapshots remain historical snapshots; new reports use the corrected counting.

## Verification and deployment notes

- Full backend regression run: **232 tests passed**. After additional migration/report cases, **29 focused tests passed**.
- Frontend capacity/inventory/assignment checks: **10 passed**; production build passed (existing large-chunk warning remains).
- Headless Chrome passed staff confirmation, historical date-unknown verification, desktop/mobile layout, and Mayor dashboard checks with disposable records. Screenshots are in `.tmp/burial-browser-review/`.
- Local PostgreSQL migration and read-only API smoke checks passed for burial records, active niches, and report analytics. A separate PostgreSQL test database could not be created because the DB user lacks `CREATEDB`; automated behavior tests ran on disposable SQLite.
- Pre-migration local backup: `.tmp/burial-rollout/before-burial-confirmation.dump`. Keep it private; it contains application data. The local upgrade script verified existing records were unchanged and zero notifications/emails were added.
- The pre-existing virtual environment references a missing Python installation. An isolated test runtime lives in `.tmp/burial-workflow-python/`; normal deployment should install `backend/requirements.txt` into a working Python environment. No deployment or server restart was performed.
