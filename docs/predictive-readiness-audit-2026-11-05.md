# GraveTrak predictive analytics readiness audit

Audit date: 5 November 2026 (Asia/Manila).

**Decision: the inspected database is not ready for a validated burial-demand or cemetery-exhaustion forecast. A capacity scenario planner is feasible, subject to inventory verification.** Application-volume trends can be shown, but the current history does not establish reliable predictive performance.

## Scope and verification

- Connected to the local PostgreSQL selected by this session's existing `DB_*` configuration. This is not verification of a hosted Render/Supabase database or the client's paper records.
- Ran aggregate SQL in a repeatable-read, read-only transaction, with read-only also set at connection level. No database records or application source were changed.
- Reviewed the application models, assignment/completion workflows, active inventory rules, and Mayor's dashboard aggregation code.
- Evidence: [aggregate query output](predictive-readiness-audit-2026-11-05.txt) and [repeatable SQL audit](../scripts/audit_predictive_readiness.sql). The SQL intentionally fixes the audit date; update it when repeating later.
- The existing Python virtual environment points to a missing interpreter. Used installed PostgreSQL `psql` instead. No application test suite or live browser verification was performed; neither is needed to establish the database counts below. UI effects are code-derived findings.

## Actual records

| Measure | Result |
| --- | ---: |
| Burial applications | 42 |
| Separate legacy applications | 4, all Review |
| Earliest/latest submission | 13 May–5 November 2026 |
| Distinct submission days | 21 |
| Completed applications | 0 |
| Recorded burial execution dates | 0 |
| Recorded scheduled burial dates | 0 |
| Applications with approval timestamps | 10 |
| Applications with a structured ground-plot link | 0 |
| Status audit events | 50, starting 31 August 2026 |
| Maintenance reports | 1 |

Application statuses: 23 pending review, 1 action required, 1 documents complete, 7 for interview, and 10 slot assigned. All 10 assigned applications refer to distinct occupied Old Cemetery niches through location text. The other 32 applications have no resolvable cemetery in the inspected fields; this can be normal before assignment but prevents cemetery-specific demand attribution.

| Submission month | Recorded applications |
| --- | ---: |
| May 2026 | 16 |
| June 2026 | 8 |
| July 2026 | 0 |
| August 2026 | 2 |
| September 2026 | 3 |
| October 2026 | 12 |
| November 2026, through audit date | 1 |

May begins at the first observed record, and November is incomplete. There are only five complete calendar months between them (June–October). July has no records; the database cannot establish whether this means no actual demand or incomplete capture. Do not use November's partial count as a full-month comparison.

The 10 valid submission-to-approval pairs have a mean of 36.02 hours and a median of approximately 0.02 hours; five are under one minute. Two application records contain test-like words in a name. These are provenance/representativeness signals, not proof that every record is test data. Validate the source of the records before training. There are no observed reversed submission/approval timestamps, but this does not establish data completeness.

## Inventory

| Inventory | Old Cemetery | New Cemetery |
| --- | ---: | ---: |
| Active ground plots, all available | 1,823 | 1,736 |
| Active niche slots | 7,842 | 6,944 |
| Active niches marked available | 7,821 | 6,938 |
| Active niches marked occupied | 21 | 6 |
| Niche rows excluded by active visibility rules | 1,664 | 0 |

- Raw inventory: 3,559 ground plots and 16,450 niche rows. There are no `Grave` rows.
- Applying the source's active-section/legacy-fallback rules yields 14,786 active niches, not 16,450. The frontend already requests active inventory; a new analytics endpoint must preserve that filtering.
- All ground plots have consistent cemetery/section links and active sections. None has an assigned/occupied application link.
- Of 27 occupied niches, 10 match an application's bracketed slot ID; 17 do not. Those 17 are not necessarily errors, but they have no verified completed-burial event in the application data.
- `approve_and_assign()` marks a niche occupied immediately on approval/assignment. Consequently, occupied inventory includes committed space before actual burial. Do not count occupied niches as completed burials.
- Slot `created_at` is the slot creation date, and `updated_at` can change for many reasons. Neither establishes interment dates. Occupant labels can contain birth/death dates, which are also not interment dates.
- These are software inventory counts, not a physical census. Confirm generated layouts and actual usable space with cemetery staff before presenting a capacity forecast as an operational fact.

## Source findings to resolve before forecasting

1. **Assigned applications also enter the completed group.** `LegacyAdminWorkspace.jsx:1496–1497` puts `slot_assigned` in both lists. `mayorApplications` concatenates them (`:4552`), and the status distribution labels the completed list as “Burial Completed” (`:4632`). The 10 assigned records can therefore inflate totals and appear as completed despite zero completed records in PostgreSQL. Keep status groups exclusive and use actual completed events.
2. **The monthly series is not completed burial history.** `processedMayorApps` (`:4528`) combines approved, scheduled, and assigned lists, then groups by `created_at` (`:4781–4783`). It omits genuine completed records and is not filtered to the selected cemetery within that calculation. Use separate submission, approval, assignment, and actual-burial series with their own dates and scope.
3. **Unknown cemetery is included in both cemetery views.** `belongsToCemeteryOrIsUnassigned()` (`:139`) intentionally includes unknown locations in either cemetery. That is acceptable for a clearly labeled shared work queue, but those records must stay in an unassigned category for cemetery-specific forecasts.
4. **Reports use scheduled dates as burials.** `views.py:96` selects `burial_date` without requiring completed status. `staff_reports.py` already uses completed status and `burial_executed_date`; use consistent event semantics for predictive inputs.
5. **Execution date is the recording day.** `workflow.py:140–142` assigns `timezone.now().date()` when staff marks completion. This can misdate late-entered records and uses the UTC date rather than explicitly converting to Manila local date. Capture/validate the actual burial date separately from the completion-entry timestamp.
6. **Niche assignment is stored as text.** `application_assignment.py:54–55` saves `burial_location`; the model has no direct niche foreign key or explicit burial-type field. Add stable cemetery/location/type linkage for reliable grouping and transfers while retaining display text.
7. **Capacity calculations differ.** `mayorInventoryAnalytics` (`:4583`) includes ground plots, but `generateMayorLiveAnalytics` (`:4799`) and fallback reporting (`:4903`) omit them. Use one consistent active-inventory calculation.
8. **“Mortality Spike Detected” is not supported by these records.** The trigger (`:4807`) compares processed application counts. Rename it to application activity if retained; it cannot establish citywide mortality.

## Feature readiness

| Proposed feature | Decision | Reason |
| --- | --- | --- |
| Current capacity dashboard | Feasible after aggregation corrections | Active inventory exists; verify physical counts and occupied/committed meaning |
| Capacity scenario planner | Feasible with explicit assumptions | User supplies monthly new-slot demand, releases, and capacity additions; not a learned forecast |
| Application-volume forecast | Exploratory only | 42 records, incomplete endpoints, gaps, uncertain provenance, no demonstrated validation |
| Completed-burial demand forecast | Not ready | Zero observed completed burial events |
| Date cemetery reaches 90% capacity | Not ready as a historical-data forecast | No measured net slot-consumption history |
| Processing-time/backlog forecast | Not ready for operational prediction | Only 10 approval pairs, concentrated in October; representative arrival/throughput history unverified |
| Maintenance prediction | Not ready | One maintenance report |

## Recommended next work

1. Correct status counting, date semantics, cemetery scope, and the shared inventory calculation before extending analytics.
2. Reconcile inventory with staff and distinguish occupied, committed/assigned, maintenance, and available capacity. Do not subtract the same assigned space twice.
3. Import or reconcile verified historical burial registers with actual interment dates, cemetery, burial type, and stable slot/application identifiers. Preserve original event dates and flag source/test records. Do not infer burial dates from death dates, assignment dates, or slot creation dates.
4. As a practical collection target, seek at least 12 months of complete monthly history; 24 or more is preferable for evaluating annual patterns. These are planning targets, not automatic guarantees or universal model requirements. Sparse records may only support aggregate forecasts.
5. Once history is trustworthy, evaluate simple forecasts on later withheld periods using rolling historical cutoffs, compare against a naive baseline, and report measured errors and prediction intervals. Select the model after validation. Do not fabricate accuracy percentages or ranges.
6. In the meantime, implement an explicitly labeled “Capacity Scenario Planner”: remaining usable slots = current usable availability − assumed additional slot consumption + verified releases + planned added capacity. Keep ground plots and niches separate; count pending commitments once; stop at zero and show unmet demand. Unknown/zero demand should not produce a guaranteed exhaustion date.

The audit added only this report, aggregate evidence, and a read-only SQL script. No forecasting feature, data cleanup, or application fix has been applied.
