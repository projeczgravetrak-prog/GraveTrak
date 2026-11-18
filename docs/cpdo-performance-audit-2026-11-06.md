# CPDO performance audit ? 2026-11-06

Scope: inspection and isolated browser profiling only. No production application edits or database writes performed for this audit. Local PostgreSQL aggregate query used an explicitly read-only transaction.

## Evidence

- Actual local database: 3,559 ground plots and 43 saved sections. Maximum niche column per section is 124; largest observed floor value is 6.
- Normal migration-seeded isolated CPDO run: 4,880 DOM elements, including 336 hidden niche buttons while dashboard is open; one observed 93 ms long task on initial load.
- Browser automation roundtrip through two animation frames: Settings 51 ms, Maintenance Requests 45 ms, Plot Records 111 ms, Planning Dashboard 35 ms. These are single-run local measurements, not production latency or benchmarks. No runtime exceptions.
- Earlier severe freeze was amplified by an unrealistic fixture using niche columns 9,901 and 9,902. React was reconciling a 9,902-entry list; this does not establish a production freeze. Correcting the fixture removes that test freeze.

## Findings

1. Hidden CPDO panels remain mounted. LegacyAdminWorkspace's Apartment Niches condition excludes hidden mounting for staff/mayor but not planning. The wall renders all slides, and its ResizeObserver treats a hidden zero-width panel as one column per slide. CPDOAnalytics and CPDOPlotRecords also remain mounted outside their selected panel. This adds avoidable render and computation work.
2. Entering Plot Records invokes refreshActiveInventory, fetching sections, plots, niches, and summary. The parent also fetches sections/pathways on this panel. Refreshing new array references recalculates inventory and section/stack summaries.
3. The planning map onMapReady callback depends on plotSectionFilter and plotStatusFilter, among other inputs. useLeafletMap's initialization/cleanup effect depends on this callback, so changes can destroy and recreate the map. A separate map-color/filter effect also traverses layers. Rebuilding geometry and event handlers can be costly with thousands of plots.
4. CPDO's layout synchronization effect can POST createColumbariumSection automatically when saved dimensions and loaded slot counts disagree. Initial requests load slots, plots, and sections independently. This is a conditional risk for extra work during loading; this audit did not demonstrate repeated writes on the actual database.
5. Full niche arrays are serialized synchronously to localStorage, including an initial write followed by the slots-change effect. This is additional shared workspace overhead, not unique to CPDO.

## Recommended order

- Mount heavy CPDO panels only when visible, preserving necessary filter state.
- Separate map initialization from styling/filter updates so filters do not rebuild geometry.
- Consolidate inventory fetches and avoid duplicate refreshes; compute shared summaries once.
- Gate automatic layout synchronization on completed inventory loading and review whether explicit section-save operations should own synchronization.

Limits: no live production browser/network profiling; the normal fixture lacks the full actual geometry and saved section layout distribution. API slowness and network/tile delays are not ruled out. The severe earlier synthetic freeze must not be reported as measured production behavior.
