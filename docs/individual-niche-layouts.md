# Individual plot / stack layouts

CPDO can give one column/stack its own floors and choose one or two independent slots per floor. The section's `estimated_stack_height` remains its default; other columns keep their own layouts.

## Using the feature

1. Open Zoning & Analytics, then a Zone's **Manage Plots / Niches**.
2. Select a niche record, or choose its Section and Stack / Column.
3. In **Plot / Stack C? layout**, choose 1?10 floors.
4. Choose **1 slot (A)** or **2 slots (A + B)** for each floor.
5. Review the slot count and select **Save Plot Layout**.

The same editor appears when CPDO clicks a niche in Apartment Niches. Existing maintenance actions remain below the layout editor.

## Record compatibility

- Migration `0043_individual_niche_layout` adds `slot_index` (default 1), `custom_layout` (default false), and a layout audit table. Existing IDs, names, statuses, and burial links remain intact.
- Every existing niche is Slot A. Adding B creates a separate available inventory row at the same cemetery/section/column/floor. Assignment, burial confirmation, transfer, maintenance, and reporting continue to use each slot's unique ID.
- A custom plot's slot count is counted from its real inventory rows. Adding B increases niche capacity, not stack count. Section capacity APIs use actual niches when available rather than multiplying a uniform floor count.
- Section niche synchronization preserves entire custom columns. Automatic CPDO startup synchronization skips sections containing custom columns. Geometry regeneration is blocked for sections with custom columns so individual positions cannot be silently flattened/reordered.
- The wall displays A/B independently and leaves a `No floor` cell where a neighboring stack has fewer floors. Searches and record tables identify the individual slot.

## Save protections

`GET/POST /api/columbariums/{id}/stack-layout/` requires CPDO/Mayor role and plot-management capability. The GET supplies the stack version; POST requires `floors`, `slots_per_floor` and `expected_version`.

Section and slot locks serialize concurrent layout changes. Stale versions return 409. Removing a floor/Slot B requires every removed row to be available, unnamed, without maintenance notes/previous status, burial records, or maintenance history. Occupied/reserved slots are never moved or copied; additions preserve their original row as A. Generic edits/deletion cannot relocate/delete custom slots. Each accepted layout change records its actor and before/after layout.

Layout edits send no email/SMS or application notifications. Normal assignment messages include Slot B when applicable.

## Local rollout and verification

`scripts/apply_individual_niche_layout.py` first verifies local PostgreSQL, creates a private pg_dump backup under `.tmp/individual-layout-rollout`, then applies 0043 inside a transaction. Checksums of existing slots, applications, ground plots and burial links must remain identical or migration rolls back. Local application of this migration preserved 16,450 existing niches and added no notifications/emails.

Regression coverage includes independent six-floor plots beside five-floor plots, A/B assignment, protected removal and stale updates, section resync preservation, actual capacity, existing section layouts/renaming, and generic endpoint protections. Disposable browser verification covers CPDO zone entry, save, wall A/B selection, mobile layout, reload, and Cemetery Staff visibility. Production deployment still requires normal release and migration steps.

## Sections API performance correction (2026-11-07)

The first capacity implementation used three correlated niche-count subqueries alongside the grouped ground-plot join. On actual local PostgreSQL this exceeded a 12-second statement timeout. The map could then lose saved-section overlays when loading failed; section records had not been deleted.

Capacity is now aggregated once into serializer context, separately from the existing ground-plot query. The same actual-capacity values and original section geometry are returned. Read-only local verification: query 85 ms, live sections HTTP response 141?153 ms, 43 saved sections, 11 active clusters with geometry. An isolated browser using the actual local map/inventory snapshot rendered 29 active zones and all 11 cluster labels, completed map preparation in 667 ms, and retained mobile cluster search. Inventory mutations were blocked during that check. Timings are single local measurements, not production guarantees. Focused section/layout/visibility regression tests: 28 passed.
