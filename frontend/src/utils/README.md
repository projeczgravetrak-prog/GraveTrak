# Frontend utilities by page and role

Start with the folder for the page you are working on. CMO means the City Mayor's
Office; its UI components are under `components/admin/mayor/`. Public visitor and
citizen pages use `user/`, and Cemetery Office pages use `cemetery-staff/`.

```text
utils/
  user/              Public map, visitor guide, GPS and navigation
  cmo/               Burial applications, document review, OCR and cause analytics
  cpdo/              Planning analytics, map controls, section editing and measurements
  cemetery-staff/    Staff dashboard, records, search and analytics
  shared/            Helpers used across pages or office roles
    analytics/       Shared dates, timing and operational trend calculations
    inventory/       Inventory, capacity, statuses and inventory update signals
    maps/            Map geometry, section layouts, pathways and routing primitives
    reports/         Report content, readiness, workbook export and test fixtures
```

## Find a feature

Paths below are relative to this directory. Tests named `*.test.js` live beside
their helper or in the folder of the UI component they test. They run during
development and are not application pages.

| Folder | Files | Purpose |
|---|---|---|
| `user/` | `publicMapPresentation.js`, `publicRecordLocation.js`, `publicStackFloors.js` | Visitor map details, finding burial locations and showing niche floors |
| `user/` | `visitorGuide.js` | Public section guide and opening hours |
| `user/` | `navigationArrival.js`, `routeCamera.js`, `routeLocation.js`, `routeUpdates.js` | Arrival detection, navigation camera, GPS requests and route updates |
| `user/` | `routeGraph.js`, `walkingService.js`, `wayfinding.js` | Nearby route connections, external walking approach and route instructions |
| `cmo/` | `applicationSearch.js`, `mayorArchive.js`, `nicheAssignment.js` | Application search, archive behavior and available niche assignment order |
| `cmo/` | `documentReview.js`, `deathCertificateReader.js`, `certificateOcrLayout.js` | Document checklist, death-certificate OCR and underlying-cause reading |
| `cmo/` | `causeAnalytics.js`, `causeAnalyticsUpdates.js` | Cause-of-death analytics filters, monthly/yearly series and update signals |
| `cmo/` | `interviewScheduling.js` | Interview dates, times and validation |
| `cpdo/` | `cpdoAnalytics.js` | Planning inventory summaries |
| `cpdo/` | `planningBrowser.js`, `planningMapInteraction.js` | Section/pathway lists and locating a planning item on the map |
| `cpdo/` | `sectionMeasurements.js`, `sectionOverlap.js` | Section measurements and conflicting geometry checks |
| `cemetery-staff/` | `staffDashboard.js`, `staffAnalytics.js`, `staffAgeAnalytics.js` | Staff inventory summaries, burial trends and age/sex analytics |
| `cemetery-staff/` | `staffMapDetails.js`, `staffSearch.js` | Staff map records and search results |
| `cemetery-staff/` | `reportSubmissions.js` | Operations-report submission tabs |
| `shared/` | `http.js`, `titleCase.js`, `titleCase.examples.json` | Session/request handling and consistent text capitalization |
| `shared/` | `citizenRequests.js`, `officeAudit.js`, `userManagement.js` | Citizen message threads, office audit labels and account edit payloads |
| `shared/analytics/` | `applicationTiming.js`, `mayorAnalytics.js` | Application durations, Manila dates and trends reused by Mayor and staff dashboards |
| `shared/inventory/` | `cpdoInventory.js`, `inventoryStatus.js`, `burialCapacity.js` | Inventory filtering/order, common status labels and burial capacity |
| `shared/inventory/` | `nicheRecords.js`, `nicheInventorySync.js` | Shared niche-record lists and updates between pages |
| `shared/maps/` | `mapBasemaps.js`, `mapPreview.js`, `mapPlotStyle.js` | Basemaps, preview tiles and plot styles |
| `shared/maps/` | `mapGeometry.js`, `pathwayAlignment.js`, `sectionAlignment.js` | Common geometry and alignment of saved drawings |
| `shared/maps/` | `planningSections.js`, `savedSectionLayout.js`, `sectionLayout.js` | Section catalogue and section/niche layout calculations |
| `shared/maps/` | `cemeteryPathways.js`, `pedestrianRouting.js` | Pathway rendering and walking-graph calculations used by office and public maps |
| `shared/reports/` | `reportReadiness.js`, `reportWorkbook.js`, `staffReportContent.js` | Report loading/date readiness, workbook downloads and staff report content |
| `shared/reports/` | `staffReportFixture.js` | Synthetic records used by report tests |

`shared/migration.test.js` covers older fixes that span both application search
and public navigation. `shared/documentPreview.test.js` and
`shared/secureDocumentPreview.test.js` cover the reusable document viewer.

Some shared files retain an office name because their calculations are also
reused by other roles. Choose a folder based on actual consumers of the helper.

## Working on these files

- Put a helper used by one role in that role's folder.
- Put a helper used across roles in the relevant `shared/` folder.
- Keep its tests beside it and import the file directly from its current path.
- Add an entry to this guide when adding a new feature area.

Run all frontend tests from `frontend/`:

```powershell
npm test
npm run build
```

`npm test` discovers tests recursively, including the role and shared subfolders.
For one file, pass its new path, for example:

```powershell
npm test -- src/utils/cmo/causeAnalytics.test.js
```
