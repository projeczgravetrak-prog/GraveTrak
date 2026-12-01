# Mayor cause-of-death analytics

The Mayor **Executive Dashboard → Cause of Death Analytics** section uses saved,
staff-confirmed underlying causes from the current uploaded death certificate.
It contains a monthly/yearly line chart (up to three leading causes), top-ten cause
ranking, age-at-death distribution, a top-five cause-by-sex comparison, and an
accessible monthly count table. Period/custom dates, cause, age group and sex
filters are applied together. The explicitly labelled death-year/date controls
refer to the deceased's date of death. Approval today does not move an earlier
death into the current year's charts. Refresh fetches the latest confirmed data.

The section is office-wide and independent of the operational cemetery selector.
Dates use **date of death**, not submission, approval or burial date. Current-year
defaults end today in Asia/Manila. Partial months/years are marked and no future
periods or predictions are drawn. Custom ranges may span up to ten calendar years,
with a matching **Last 10 years** shortcut. The limit is measured backwards from
the selected end date, clamping February 29 to February 28 where necessary.
A rolling decade can touch 121 month buckets because its first and last months
are only partly selected; all buckets remain available in the monthly table.

Ranges longer than 24 months initially show yearly sums for readability. Staff
can switch between Monthly and Yearly without refetching or changing the totals.
Long monthly graphs scroll inside the chart, initially at the latest month, with
enough horizontal spacing to inspect every month on desktop and mobile.

## Counting and interpretation

- Count once per eligible burial-assistance application. Rejected/cancelled
  applications and future deaths are excluded. Retained archived applications
  are included if otherwise eligible. This is not identity-based deduplication
  across multiple applications for the same person.
- Include only a nonblank, non-placeholder cause with a confirmation timestamp
  whose review version matches the current death-certificate file version.
  Other document types, stale reviews and OCR suggestions are not chart data.
- Show a separate **For confirmation** count for current unconfirmed suggestions,
  and **Not recorded** for the remaining eligible records without a confirmed
  cause. Coverage and those two counts use the selected dates, age and sex;
  the cause filter narrows the confirmed charts.
- Calculate age at death from birth/death dates when present; otherwise use the
  stored deceased age. Invalid/missing ages have a separate Not recorded group.
  Age groups match the existing decade groups, ending in 90+. Missing sex is
  separate from the stored Other value. Applicant demographics are never used.
- Combine capitalization/whitespace differences only. Do not automatically merge
  abbreviations, spelling variants or related conditions, or assign ICD codes.
  These are confirmed certificate labels, not official ICD-selected mortality
  classifications. The original transcription remains unchanged.
- Percentages describe matching confirmed application records. Explicit notes
  account for causes outside the top-three, top-five and top-ten chart limits.
  These counts are not citywide mortality totals or population mortality rates.
- Location analytics remain deferred: the application currently lacks a verified
  residence field for the deceased. Applicant address and birthplace are not used
  as substitutes.

## API and access

`GET /api/burial-applications/cause-of-death-analytics/` accepts `start_date`,
`end_date`, `cause`, `age_group` (`all`, decade start `0`–`90`, `unknown`) and
`sex` (`all`, `M`, `F`, `O`, `unknown`). Defaults are current year to date and all
causes/demographics. Invalid or future ranges return HTTP 400.

Only the Mayor role with `generate_reports` can access this aggregate. Other
roles remain forbidden even if granted report capability. Responses are private,
no-store, and contain aggregate labels/counts only, without personal names,
addresses, application references, document URLs or medical text beyond confirmed
cause labels. The reader uses two database queries independent of record count.
No schema migration or data backfill is needed, and the endpoint makes no writes.

The UI refreshes when returning to the dashboard, after relevant saved application
or document changes, on browser focus/visibility, and approximately every 15 seconds
while visible. A metadata-only browser signal supports updates from other tabs.
No medical data is stored in that signal. Selected and unapplied draft filters are
preserved; the selected year remains available even if its last eligible record is
removed. The old retained-panel wrapper was removed here so hiding the dashboard
actually stops polling and aborts its pending request.

Background updates retain the charts while loading and display an update timestamp.
If an update fails, the last loaded data is explicitly marked stale with a retry
action. Initial/manual load failures display an error state without successful
zero counts. Requests are cancelled on filter changes or leaving the dashboard,
and late old-filter responses cannot overwrite new data. Applying filters remains
explicit.

## Validation

- 69 backend analytics/certificate/demographic tests passed on disposable PostgreSQL.
- Full frontend suite: 451 tests passed. Production build and Django system/schema
  checks passed; no migration changes were detected.
- `backend/api/tests/test_cause_analytics.py` covers confirmation/version guards,
  dates, ten-year/leap-day boundaries, exclusions, age/sex/cause filters, normalization, chart limits, access,
  privacy, read-only behavior and bounded database queries.
- Frontend tests cover Manila dates, period validation, chart series, empty data,
  coverage, sex filters, omitted causes, yearly sums and complete accessible monthly counts.
- `node scripts/test_cause_analytics_browser.cjs` exercises the actual dashboard
  with synthetic records and a disposable API, including filters, keyboard chart
  interaction, automatic updates after confirmation, accepted applications with
  earlier death years, ten-year periods with monthly/yearly switching, chart scrolling,
  pause/resume across panels, background/manual error recovery and desktop/mobile layouts.
  Screenshots/results are written to `.tmp/cause-analytics-browser`.
- The browser script builds against its disposable `/api`; run `npm run build`
  from `frontend` afterward to restore the normal configured production build.

Build/restart the backend and frontend normally for other environments. These
local changes do not deploy to hosted services.

## Predictive forecasting

The Mayor dashboard's predictive panel estimates monthly or annual counts of
eligible burial-assistance application records grouped by the deceased's
`deceased_date_of_death`. A cause-specific forecast uses only a non-placeholder,
staff-confirmed cause tied to the current uploaded death-certificate version.
The total series also includes eligible records whose cause is unknown or
unconfirmed. This is not a forecast of every Lucena death, an official mortality
rate, an individual's outcome or a future medical cause.

### Production forecast and ETS comparison

The production default is one ETS(A,Ad,N) model for all causes and forecast
horizons. ETS(A,Ad,N) fits an additive damped trend without seasonality; the
trend effect fades farther across the forecast horizon. The fixed
configuration is controlled by `GRAVETRAK_FORECAST_MODEL`, which defaults to
`ets_aadn`.

The API evaluates the configured model at three chronological origins. A
separate middle period calibrates its estimated 80% and 95% intervals. The
latest period reports historical MAE, RMSE, WAPE, MASE, bias and interval
coverage where defined. The 29 November 2026 read-only ETS comparison found
that ETS(A,Ad,N) had selection MASE 0.746, but its later final-test MASE was
about 13.6% worse than its paired Moving Average baseline. No ETS configuration
met the pre-set 5% improvement rule. ETS(A,Ad,N) is nevertheless the configured
production model because it was the requested configuration; this choice does
not imply that it outperformed Moving Average.
Detailed results are in [`ETS_FORECASTING_DOCUMENTATION.md`](../ETS_FORECASTING_DOCUMENTATION.md)
and [`docs/ets_forecast_comparison.json`](ets_forecast_comparison.json).

Forecast lower bounds are clipped at zero. ETS(A,Ad,N) can miss recurring
seasonal patterns and sudden changes. ETS fit failures return an unavailable
status instead of silently substituting another model.
The minimum history and record-activity checks continue to apply.

### Database forecasts and internal test fixture

The dashboard always uses database records and counts saved, randomly assigned
cause labels when they meet the same analytics criteria. It identifies their
origin alongside the charts. For internal testing, an explicit
`cause-of-death-forecast/?demo=true` API request generates a separate in-memory
history and returns `provenance.is_synthetic`. The management command
`python backend/manage.py generate_forecast_demo` writes a marked JSON fixture
under `.tmp/` and never seeds PostgreSQL. Synthetic outputs demonstrate software
behavior only and must not be presented as real cemetery data.

The forecasting dependencies include NumPy, SciPy and statsmodels. No forecast
table or persisted fitted model was added. The existing five-minute aggregate
cache remains in use.

At the earlier shared demo database snapshot (22 November 2026), there
were 42 application records, 41 synthetic cause labels and 35 records after
forecast quality exclusions. That historic snapshot did not have enough history
for the then-current model requirements; this document does not claim it reflects
the live database today. Forecast availability depends on the current complete
monthly or annual history and consistent review coverage.

A read-only comparison on 29 November 2026 found 1,984 source rows, 1,957
eligible applications and 141 complete months (February 2015 through October
2026). Of the eligible applications, 1,922 carried a saved, randomly assigned
cause label. Those labels limit the interpretation of category-level results.
