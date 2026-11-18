The Cemetery Staff, Mayor's Office and CPDO now use the same Niche Records page,
`frontend/src/components/admin/shared/NicheRecords.jsx`, through the existing
`panel-columbarium-records` navigation target.

The shared page retains the CPDO design: cemetery selector, five status summary
cards, directory search, section/status filters, optional floor/sort filters,
active-filter chips, pagination, CSV export and a details drawer. Desktop tables
switch to mobile cards using the existing responsive stylesheet. Extra Staff map
actions wrap on narrow screens, including in the drawer footer.

Existing office callbacks are retained. View Niche opens the correct cemetery,
section and focused niche. Staff also retains View Map with its exact niche target.
Manage record in the details drawer opens the existing office management flow;
the CPDO plot manager and Staff/Mayor record controls remain separate. Backend
permissions and data models are unchanged.

The page now loads lazily on first visit for every office and retains independent
Old/New Cemetery filters and pagination when hidden. Niche loading errors and
retries are independent of ground-plot requests. Retry requests only niche
inventory, validates the response and keeps unrelated plot-loading errors.

The active page is `admin/shared/NicheRecords.jsx`. Its CPDO stylesheet remains
shared with Plot Records. The unused `CPDONicheRecords.jsx` compatibility export
and the old `GraveRecordsTable` component/styles were removed during the
November 13 cleanup after confirming no app or test imports remained.

Original source and verification hashes are saved in
`data-backup/shared-niche-records-ui-20261109221636`. No database changes were made.

Validation completed:

- 10 existing tests for niche filters/counts, inventory sync and Staff map targets.
- 24 server-rendered page scenarios across three offices and two cemeteries,
  including ready, loading, failed-loading and empty results.
- 20 callback checks for cemetery selection, management, niche and Staff map
  navigation, plus three retry scenarios (success, network error, malformed data).
- Frontend production build.

No browser session was available for a live visual or modal interaction check.
The render checks verify actual components and workspace callbacks, not browser
layout or focus behavior. Run the focused checks from the repository root with:

```powershell
node .tmp/review-shared-niche-records.cjs
node --test frontend/src/utils/shared/inventory/nicheRecords.test.js frontend/src/utils/shared/inventory/nicheInventorySync.test.js frontend/src/utils/cemetery-staff/staffMapDetails.test.js
```
