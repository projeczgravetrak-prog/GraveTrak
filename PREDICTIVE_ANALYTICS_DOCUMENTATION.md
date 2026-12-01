# GraveTrak Cause of Death Predictive Analytics

## Current implementation: one ETS(A,Ad,N) model

The dashboard and forecast API use ETS(A,Ad,N) for every eligible cause and
forecast horizon by default. This additive-error model fits a damped additive
trend and no seasonal component. It can follow a sustained rise or fall while
gradually reducing the trend's effect farther into the forecast. If the fitted
trend is close to zero, its point forecast can still be nearly level. The
dashboard identifies the configuration, shows the per-period estimate and
horizon total, and reports historical validation metrics.

### Why ETS(A,Ad,N)

The 29 November 2026 read-only comparison used five monthly series (the total
and four supported cause categories) at 1-, 2- and 3-year horizons. Among ETS
candidates, ETS(A,N,N) had the best selection MASE. The preferred damped-trend
configuration ETS(A,Ad,N) had selection MASE 0.746, but its final MASE was
1.832, about 13.6% worse than its paired Moving Average baseline; its
timestamp-restricted final result also lost. It did not meet the pre-set
accuracy rule. ETS(A,Ad,N) is enabled because it is the requested configuration,
not because the evaluation proved it more accurate. Full per-series results are in
[`ETS_FORECASTING_DOCUMENTATION.md`](ETS_FORECASTING_DOCUMENTATION.md) and the
machine-readable [`docs/ets_forecast_comparison.json`](docs/ets_forecast_comparison.json).

### Validation and readiness

Each request evaluates the fixed production model at three chronological
origins, using only counts available before each test block. The middle block
calibrates 80% and 95% interval widths separately; the latest block reports
MAE, RMSE, WAPE, MASE, bias, and observed interval coverage where defined. The
displayed forecast is then refit to recent complete history. ETS(A,Ad,N) models
a damped trend but no seasonality, so it can miss recurring patterns or sudden
changes. The model is fixed across all categories and horizons; it
does not switch automatically based on a series. Four additive ETS
configurations remain available for evaluation, but ETS(A,Ad,N) is the
configured production choice.

| Horizon | Minimum complete monthly history | Minimum complete annual history |
| --- | ---: | ---: |
| 1 year | 60 months | 10 years |
| 2 years | 96 months | 13 years |
| 3 years | 132 months | 16 years |

The existing activity and record-quality checks also apply. The forecast,
history and model-info endpoints retain their existing routes and data
availability statuses. The model-info response reports the configured
production model and historical metrics. The dashboard uses database records,
and the separate synthetic fixture remains available for internal testing.

Verification results for the current ETS implementation and comparison are
recorded in the linked ETS documentation and test reports. The live comparison
used a read-only snapshot: 1,957 eligible applications, 141 complete months,
10 complete years, and 1,922 records with randomly assigned cause labels.
Cause-specific accuracy therefore is not medically validated.

**Defense explanation.** “The deployed forecast uses ETS(A,Ad,N) for all eligible
categories and horizons. It estimates an additive damped trend without
seasonality. We compared it with Moving Average on the same chronological
periods. The evaluation did not show that ETS is more accurate on the later test
period; we selected the requested configuration and disclose that
limitation. The chart shows estimates and estimated uncertainty.”

## Historical reference: earlier multi-model implementation

The sections below describe the previous forecasting release and its test
evidence. They are retained for comparison with the current single-model workflow.

### Multi-model implementation update - 29 November 2026

The request-time forecaster now compares the original benchmark methods with
ETS/Holt-Winters, a small AIC-searched SARIMA family, an adaptive Poisson or
Negative Binomial count GLM, a recursive random forest, and a top-three ensemble.
The final chronological test block is held out from model ranking. The API returns
per-model MAE/RMSE/WAPE/MASE, the selected model and reason, baseline comparison,
80% and 95% estimated intervals, and candidate skip reasons. The dashboard draws
both interval bands and highlights the deployed row.

The explicit `demo=true` forecast mode generates marked synthetic history in
memory and bypasses PostgreSQL. The `generate_forecast_demo` management command
writes the same sort of synthetic fixture to a JSON file without inserting or
changing any database rows. No schema migration or trained-model persistence was
added. The dashboard uses the saved application history directly. A 29 November
2026 read-only check found 1,958 eligible applications and 141 complete months
(February 2015 through October 2026). The total monthly forecast returned `ok`
at each of the supported horizons. Of the eligible applications, 1,941 had
randomly assigned cause labels saved in the database. These labels are included
in category analysis and their provenance is shown.

Current forecasting implementation: 29 November 2026, Asia/Manila.

## Update: authorized fictional demo data, 22 November 2026

The owner confirmed that the existing application records are fictional demo
records and authorized random cause labels for blank entries. This supersedes
the earlier read-only deployment status below; the original 21 November
audit remains as historical evidence.

The authorized shared update completed at **00:37 Asia/Manila on 22 November**:

| Verified result | Value |
| --- | --- |
| Existing demo applications | 42 |
| Synthetic cause assignments added | 41 |
| Skipped because no uploaded death certificate exists | 1 |
| Existing migration applied | `0048_death_certificate_cause_review` |
| Remaining pending migrations | 0 |
| Current-year chart records / distinct labels | 40 / 8 |
| Current-year records without a cause | 1 |
| Remaining seedable blank causes on preview | 0 |
| Predictive status | `insufficient_data`, zero forecast points |

One assigned record belongs to the previous death year, so the default 2026
historical charts display 40 rather than all 41 assignments. The predictive
preprocessor retains 35 records after excluding two inconsistent date records
and five records in possible-duplicate groups. These existing data-quality issues
were reported, not edited. The assigned cause distribution is synthetic and is
recorded in `.tmp/demo-causes-20261122-003224/verification.json`.

The verified backup is
`.tmp/demo-causes-20261122-003224/before-demo-causes.dump`. Hash comparisons
confirmed that all pre-existing business-table columns were unchanged. No
notifications were sent. A subsequent read-only check of the actual historical
and predictive API actions succeeded and exposed the expected synthetic markers.

`populate_demo_causes` previews by default. Applying requires `DEBUG=True` and
`--apply --demo-only`. It chooses from eight demonstration labels using a
reproducible random seed per application, without weights or any claim about
medical frequencies. It preserves every nonempty existing cause, skips closed
applications and records without an uploaded death certificate, and does not
change death dates or add history. Running it again preserves assigned values.

Each assignment is marked with `[SYNTHETIC-DEMO-CAUSE:v1]` in the existing review
message. No new model field or migration was added. A save timestamp allows the
existing chart pipeline to include demo values, while the source stays blank and
no staff reviewer is attributed. The API exposes `is_demo`, analytics returns
synthetic provenance, document review says **Synthetic demo**, and both analytics
sections display a demo notice. Such assignments are not certificate
transcriptions or medically verified observations. A later explicit human
confirmation replaces the demo marker with normal review provenance.

The one-time shared-database wrapper is
`scripts/populate_supabase_demo_causes.py`. It verifies the configured Supabase
target, permits only the existing additive `0048` migration, saves and validates
a private PostgreSQL public-schema backup, and applies migration/seeding in one
transaction. It compares hashes of all original business-table columns and rolls
back if any original application, date, document, user, inventory or workflow row
changes. Only review rows and the migration's metadata/new column are intended
changes. Backup and verification artifacts stay under the ignored `.tmp/` folder.

```powershell
# Preview against an already migrated configured database:
python backend/manage.py populate_demo_causes --seed 20261122
# Shared Supabase preview; --apply --demo-only is required to perform changes:
python scripts/populate_supabase_demo_causes.py
```

Randomized demo causes do not make the short historical window sufficient for
validated forecasting. Any later metrics derived from fictional data demonstrate
software behavior, not performance on real cemetery records. Remove or replace
synthetic data before adopting the database for real operations.

Additional files for this update: `api/shared/demo_causes.py` stores the provenance
marker/note; `api/management/commands/populate_demo_causes.py` is the repeatable
seeder; `api/tests/test_demo_causes.py` tests its guard, preservation, skipped
records, repeatability and aggregate provenance. Existing `cause_analytics.py`,
`cause_forecasting.py`, and `cause_of_death.py` expose demo metadata. The Mayor
analytics components and `CauseOfDeathDetails.jsx` display that metadata, and
`demoCauseLabels.test.js` verifies that synthetic values are not presented as
staff-confirmed transcriptions. The predictive browser fixture now checks the
demo notices too.

Update verification: **113 targeted PostgreSQL tests passed**, **448 frontend
tests passed**, production build passed, and the actual dashboard browser check
passed with both demo notices visible. These counts describe this update's runs;
the earlier full-suite results below remain dated evidence.

## 1. Feature overview

The Mayor's Executive Dashboard now contains **Cause of Death Predictive
Analytics**, immediately below the existing historical cause charts. It forecasts
recorded burial-assistance applications by **date of death**, either in total or
for a staff-confirmed certificate label. These are estimates of recorded counts,
not diagnoses, individual death predictions, population mortality rates, or
citywide death totals.

## 2. Problem and 3. objectives

Historical charts explain what is in the database. The new module assesses whether
that history can support a forward estimate, compares statistical methods, exposes
their measured errors, and refuses unsupported forecasts. The objectives are
transparent data preparation, chronological evaluation, appropriate forecast
horizons, and an understandable presentation suitable for capstone defense.

## 4. Data source and actual readiness audit

The React Vite frontend is `frontend/`; the Django REST backend is `backend/`.
The original implementation is `api/offices/mayor/cause_analytics.py` and
`src/components/admin/mayor/CauseOfDeathAnalytics.jsx`. The existing API is
`/api/burial-applications/cause-of-death-analytics/`.

Relevant relationships:

- `BurialApplication.deceased_date_of_death`: required database date of death.
- `BurialApplication.deceased_name` and `deceased_date_of_birth`: internal quality
  checks; names and birth dates are never returned by the predictive API.
- `BurialApplication.documents`: foreign key from `BurialDocument`; the database
  allows one document per application/document type.
- `BurialDocument.cause_review`: one-to-one `DeathCertificateReview` with the
  confirmed `cause_of_death`, `verified_at`, and `document_version`.
- `BurialDocument.file_version`: the review must refer to this current version.

The existing serializers remain unchanged: Mayor document/record serializers are
in `api/offices/mayor/serializers.py`; shared application serializers are in
`api/shared/application_serializers.py`. `ForecastFilters` validates predictive
query parameters. No model or database schema changes were added.

A repeatable-read, read-only audit of the Supabase connection configured for
`START-SUPABASE.ps1` returned:

| Audit measure | Actual result |
| --- | --- |
| Application rows | 42 |
| Earliest death date | 3 December 2025 |
| Latest death date | 25 October 2026 |
| Null death dates | 0 |
| Eligible-status rows by death year, before duplicate checks | 2025: 1; 2026: 41 |
| Existing cause-review table | Missing in this shared database |
| Defensible live model/MAE/RMSE | Unavailable |

This is a schema and history limitation, not a model-training failure. The shared
database lacks the table created by existing migration
`0048_death_certificate_cause_review.py`. The new endpoints return an actionable
HTTP 503 in that case. No shared schema or records were changed during this task.
Even after the existing schema is brought up to date, the observed death-date
window is too short for the module's minimum forecasting requirements. The raw
42-row count is **not** a claim that all 42 will survive preprocessing.

## 5. Data preprocessing

1. Read application rows and current certificate reviews in one ORM query.
2. Count application primary keys once, even if an unexpected join repeats a row.
3. Exclude rejected/cancelled applications, missing/invalid/future death dates,
   and birth dates later than death. Never substitute burial, approval,
   submission, record creation or burial execution dates.
4. Restrict analysis to January 1 twenty calendar years before the current year
   through today. Older records are counted in an exclusion diagnostic.
5. Flag applications with the same normalized deceased name and death date as
   possible duplicates. Exclude the entire ambiguous group from this module;
   do not silently merge people. This conservative check can exclude different
   people with the same name/day and cannot detect every duplicate. Staff review
   is required. Original records remain untouched.
6. Normalize cause labels using Unicode NFC, case folding and whitespace only.
   Do not merge abbreviations, synonyms, spelling variants or clinical conditions.
7. Include only a non-placeholder, staff-confirmed label whose review version
   matches the current nonempty death certificate. Ignore other document types,
   OCR suggestions, stale reviews, null and unknown labels for category series.
   Total series include eligible records whose cause is unconfirmed/unknown.
8. Aggregate monthly counts and annual counts; fill missing database bins with
   zero. Zero means no matching records, not verified absence of deaths.
9. Exclude the first observed month/year because the start of data capture is
   unknown, and exclude the current month/year because it is incomplete. Annual
   year-over-year changes compare complete years and are undefined when the
   previous total is zero. Historical partial counts remain available separately.

Forecast totals can differ from the existing historical charts because the latter
count confirmed labels only, use their selected filters, and do not apply the new
ambiguous-identity exclusion. The UI explains this difference.

## 6. Models and forecast generation

The six existing benchmark families remain candidates: last value (naive),
historical mean, moving average, simple exponential smoothing (three alpha
settings), seasonal naive, and drift. The benchmarks are not described as
machine-learning models. The backend also tests these statistical and ML models:

| Candidate | Implementation |
| --- | --- |
| ETS / Holt-Winters | Additive trend, damped additive trend, additive seasonal, and damped seasonal variants. Seasonal fits use period 12 and need more history. |
| SARIMA | A small grid of nonseasonal and seasonal SARIMAX orders, seasonal period 12; the order is chosen by AIC within each training fold. |
| Count GLM | Trend and calendar-month terms with Poisson counts. Pearson dispersion above 1.25 selects a Negative Binomial GLM with a training-only method-of-moments dispersion estimate. |
| Random forest | Recursive monthly forecast using lag 1/2/3/12, rolling means for 3/12 months, and month-of-year one-hot features. |
| Top-three ensemble | Pointwise average of the three best candidates from the selection folds. Its members are chosen without using the final test block. |

Model minimums are maintained in `MODEL_CONFIG`. An unavailable candidate is
skipped with its minimum-history, unsupported-frequency, missing-dependency or
fit-failure reason. The original 60-complete-month / 8-complete-year and
activity-density safeguards still apply before candidate-specific checks. No
model is fit just to create a forecast when the observations are too short.

Point forecasts are nonnegative expected application counts. Display totals are
rounded half up; selection and interval calculations use unrounded values.
The first forecast year is compared with the most recent complete 12 months or
calendar year. A percentage change is omitted when the comparison actual is zero.

## 7. Model selection and frequency rationale

Monthly forecasting is preferred when eligible; otherwise annual forecasting is
evaluated. These are explicit conservative product rules, not universal sample
size theorems or proof of representativeness:

| Criterion | Monthly | Annual |
| --- | --- | --- |
| Benchmark minimum complete observations for 1/2/3 years ahead | 60 / 96 / 132 | 8 / 11 / 14 |
| Benchmark initial training minimum | 24 months | 5 years |
| Final test block for 1/2/3 years ahead | 12 / 24 / 36 months | 1 / 2 / 3 years |
| Minimum total recorded counts | 30 | 16 |
| Total-series nonzero periods | At least 75% | At least 6 |
| Category-series nonzero periods | At least 12 | At least 6 |
| Recent recorded activity | Positive latest 12-month total | Positive latest 2-year total |

Model-specific minimum training sizes are additional to the table: ETS additive
requires 36 monthly / 10 annual observations; damped ETS 48 / 12; seasonal ETS
60 / 72 monthly observations; SARIMA 72 monthly observations; count GLM 36
monthly / 12 annual observations; and random forest 60 monthly observations.
Annual SARIMA, seasonal ETS and random-forest candidates are skipped because
those model forms need monthly seasonality or lag features.

Monthly frequency is preferred when it supports at least one horizon; the UI
does not switch a qualifying monthly series to annual solely to offer a longer
horizon. Empty, short, sparse and dormant series return no predictions. The
thresholds are product safeguards, not universal sample-size theorems.

## 8. Training and validation methodology

Let `H` be the requested horizon in observations. The final `H` observations are
reserved as a held-out report block. Before that block, two expanding-window
rolling-origin folds evaluate candidates in calendar order; each fold trains
only on its earlier prefix. Candidates are ranked by pooled MAE, with RMSE as a
tie-breaker. A top-three ensemble is computed from selection-fold model rankings.

A statistical, ML or ensemble candidate is selected only when its selection-fold
MAE beats the best benchmark. Otherwise the best benchmark is retained and the
response says why. The final test block does not tune models, ensemble members or
the baseline fallback. It reports held-out metrics for the selected model and
best benchmark only. The selected method is then refit on all eligible complete
observations for deployment.

The last block remains a limited historical check, not an unbiased guarantee of
future performance. Annual one-year testing has one final observation. Fold
errors can be correlated, and model ranking on two folds can be unstable. More
independent history and prospective monitoring are needed for stronger claims.
No fold is shuffled and no future value enters an earlier training prefix.

## 9. Metrics, results and prediction intervals

For `m` test observations, actual counts `a` and forecasts `p`:

- `MAE = sum(abs(a-p)) / m` (counts per observation).
- `RMSE = sqrt(sum((a-p)^2) / m)` (counts per observation).
- `WAPE = 100 * sum(abs(a-p)) / sum(a)`; undefined when actual total is zero.
- `MASE = MAE / mean(abs(y[t]-y[t-1]))` over the training prefix; undefined when the naive scale is zero.

MAPE and invented accuracy percentages are not used. The UI shows the selection
fold comparison for every model, skipped-model reasons, selected model, final
held-out metrics, best-benchmark metrics, exact training and validation ranges,
observation counts and generation timestamp.

Every forecast point contains 80% and 95% estimated lower and upper bounds, with
lower bounds clipped at zero. SARIMA intervals use `SARIMAX.get_forecast()`;
Poisson and Negative Binomial GLMs use their conditional predictive count
distributions. ETS uses training residual bootstrap because the selected
Holt-Winters implementation does not expose a calibrated count prediction
interval. Random forest uses walk-forward residual calibration and bootstrap
simulation; the ensemble uses selection-fold residuals. These intervals are
estimated ranges, not guarantees. GLM intervals omit parameter uncertainty,
residual bootstrap assumes the past errors are informative, and dataset coverage
uncertainty is not included.

**Shared database snapshot:** the last documented snapshot is dated 22 November
2026: 42 application rows, 41 randomly assigned synthetic cause labels, and 35
records remaining after documented forecast quality exclusions. It is too short
for the new model-specific minima, so no live forecast can honestly be reported.
That fixture is synthetic and its metrics must not be interpreted as cemetery
forecasting accuracy.

**Synthetic unit-test checks only:** `[0,2,4]` against `[1,2,2]` produces MAE 1,
RMSE `sqrt(5/3)` (approximately 1.291), and WAPE 50%. A deliberately repeating
84-month fixture selects seasonal naive with zero error. These check the
implementation mathematically; they are not cemetery performance measurements.

## 10. Forecast interpretation and uncertainty

Solid blue lines represent historical recorded counts. Dashed purple lines and
a shaded forecast region represent estimates after the marked boundary. Exact
values are available in an accessible table. Summary cards show the selected
category's horizon total, the leading forecastable confirmed category, first-year
change and model. The leading category is ranked by unrounded expected totals only
among categories with sufficient data and the same frequency and exact forecast
calendar periods as the selected chart. Categories are independently fitted:
they need not sum to the total, and an ineligible category could be more frequent.

The explanation is generated from the actual forecast-versus-history difference.
No hardcoded growth rate or trend is shown. Shaded 80% and 95% bands are labelled
estimated prediction intervals. The API exposes the interval method for the
selected model, and the chart table lists each bound. Intervals do not repair
short history, missing coverage or changes in cemetery and application practice.

## 11. System architecture

```text
Existing PostgreSQL / Supabase records
  -> application + current certificate review ORM query
  -> cleaning, duplicate diagnostics, monthly/yearly aggregation
  -> frequency and horizon eligibility
  -> rolling-origin benchmarks, ETS, SARIMA, GLM, random forest and ensemble
  -> held-out reporting, nonnegative forecasts and estimated intervals
  -> protected Django REST actions
  -> React Mayor dashboard, comparison table and interval-band chart
```

`cause_forecasting.py`, `cause_forecasting_engine.py` and
`cause_forecast_models.py` separate retrieval, preparation, model fitting,
selection, intervals and report formatting. `statsmodels`, `scikit-learn`,
`pandas`, `numpy` and `scipy` are required. Fits remain request-time and in
memory; the existing five-minute aggregate cache is retained. No schema migration,
external data source or persistent trained model is added.

## 13. Django API integration

Existing token authentication and Mayor **generate_reports** capability apply to
all three GET actions under `/api/burial-applications/`:

| Action | Output |
| --- | --- |
| `cause-of-death-history/` | Monthly/annual history, ranked label frequencies, quality diagnostics and limitations |
| `cause-of-death-forecast/` | History, chosen series, expected counts, supported horizons, model/metrics, training, timestamps, warnings |
| `cause-of-death-model-info/` | Selection/status, model/metrics, readiness, training and limitations, omitting chart/history arrays |

Query parameters: `cause` (optional normalized confirmed label; empty = total),
`horizon` (integer 1, 2 or 3; default 1), and `demo` (boolean, default false).
Set `demo=true` to use an isolated in-memory synthetic scenario. Example:

```http
GET /api/burial-applications/cause-of-death-forecast/?horizon=1&demo=true
Authorization: Token <existing-token>
```

Valid requests with inadequate data return HTTP 200 and
`status: insufficient_data`, an empty `forecast`, null `model`, readiness counts
per-model readiness and empty `supported_horizons`. A valid but unavailable
horizon returns `status: unsupported_horizon` and the supported alternatives.
Successful responses include per-model validation rows and skip reasons, the
selected model and rationale, best-benchmark comparison, final test metrics,
80%/95% bounds, and a provenance marker. Invalid query values return HTTP 400;
other roles are forbidden even with report capability. Missing existing
cause-review schema returns HTTP 503 for database mode. Demo mode never queries
that schema. Unknown category labels return insufficient data. The summary's
`forecasted_recorded_applications` is the correctly named count; the earlier
`forecasted_recorded_deaths` key remains as a compatibility alias for the same
application-record count, not a citywide death estimate.

Authorized aggregate responses use private/no-store HTTP headers and contain no
names, application references, addresses, certificate files or document URLs.
The server's existing Django cache retains aggregate reports for 300 seconds.
Each request re-reads and hashes the cleaned aggregate snapshot, so edits,
deletions and certificate-version changes invalidate results on the next request.
Horizon-specific model selection is reused across cause-filter switches. No
personal records or identity keys enter the cache key or response. Reads and
fitting are synchronous; large future datasets may require a scheduled fitting
worker and operational monitoring.

## 14. React integration

`CauseOfDeathPredictiveAnalytics.jsx` is mounted within
`CauseOfDeathAnalytics.jsx`. It uses the existing `apiFetch` authentication/error
handling, `watchCauseAnalytics` polling/invalidation/abort behavior, Mayor styles,
blue/purple colors and SVG approach. No chart library was installed because the
existing charts are custom SVG.

The cause selector is independent of the historical chart filters; this is stated
on screen to prevent fitting only the current historical year. Unsupported
horizons are disabled. The chart scrolls internally on mobile, draws 80% and 95%
estimated interval bands, and includes exact point/bound values in its accessible
table. The comparison table shows each candidate's MAE/RMSE/WAPE/MASE, marks the
selected row and explains skipped-model reasons. The dashboard requests database
forecasts, including eligible saved cause labels with their origin indicated.
The separate in-memory scenario remains available through the testing API. A resize
observer keeps the latest forecast visible after layout changes.
Initial failures show retry without a successful empty chart. Background failures
retain explicitly stale data. Leaving the dashboard aborts pending requests and
stops polling. Updates to confirmed causes trigger the existing metadata-only
invalidation signal; medical records are not written to local storage.

## 15. Scientific and ethical limitations

- Forecasts are uncertain estimates of **recorded applications**, not guaranteed
  future deaths. A record can precede actual cemetery burial or completion.
- The cemetery assistance cohort is not all deaths in Lucena City and has no
  population denominator for a mortality rate.
- Capture coverage, confirmation coverage, policy, migration/import practices and
  burial behavior can change over time. Calendar completeness is not verified
  recording completeness. Zero filling is an explicit conditional assumption.
- Label normalization is not ICD classification or medical interpretation.
- Duplicate screening is conservative and imperfect; small categories may remain
  ineligible even when the total series qualifies.
- Forecasts do not establish future medical causes, diagnose disease or estimate
  any individual's mortality risk.
- The 80%/95% bands are estimated intervals, not guarantees. SARIMA uses its
  forecast distribution; count GLM intervals are conditional on fitted parameters;
  ETS and random-forest/ensemble bands use residual bootstrap approximations.
  They do not account for coverage changes, parameter uncertainty in every model,
  or unobserved population deaths.
- Short rolling validation, changing trends, independent category models and the
  baseline fallback limit the strength of performance claims.

## 16. Testing and verification

Current verification for the model-based forecast update (29 November 2026):

- Backend forecasting: **49 passed** against a disposable PostgreSQL instance.
  Evidence: `.tmp/predictive-analytics-final4/pytest-output.txt`.
- Focused predictive frontend tests: **7 passed** with no failures.
- Full frontend suite: **452 passed, 1 failed**. The failure is an unrelated
  application-workspace assertion expecting `Approved &amp; Assigned` while the
  rendered label is `Approved &amp; assigned`.
- Production Vite build: **passed**. Vite reported the existing large-chunk
  advisory for bundled assets.
- `git diff --check`: **passed**; Git emitted only line-ending notices.

The older test counts below document the 21-22 November 2026 baseline-only
predecessor; they do not validate the current model suite. The shared database
was not modified. Forecast model tests use deterministic synthetic series and
database integration tests use disposable databases.

- Targeted PostgreSQL: **105 passed**, including forecasting, existing historical
  analytics and certificate review tests. Evidence:
  `.tmp/predictive-analytics-postgres/pytest-output.txt`.
- Full PostgreSQL regression: **619 passed**, one existing cloud-storage
  socket-guard warning. Evidence:
  `.tmp/predictive-verified-postgres/pytest-output.txt`. The initial full run
  exposed an existing title-case test referencing a moved fixture; its path was
  corrected to `frontend/src/utils/shared/titleCase.examples.json` and the full
  regression then passed.
- Final focused forecasting run after the additional matching-calendar ranking
  safeguard: **43 passed**. Evidence:
  `.tmp/predictive-ranking-postgres/pytest-output.txt`. This includes the newly
  added ranking regression beyond the 619-case full run; it is not a separate
  claim that 662 unique tests exist.
- Final complete frontend suite: **446 passed, zero failures**. Evidence:
  `.tmp/predictive-frontend-tests.log`.
- Existing historical analytics browser workflow passed: filters, original
  monthly/yearly charts and tables, keyboard interaction, ten-year windows,
  certificate confirmation updates, hidden-panel polling, error recovery and
  desktop/mobile layout.
- Django system checks passed; `makemigrations --check --dry-run` reported
  **No changes detected**. `git diff --check` passed.
- Production Vite build passed. The existing large-chunk advisory remains.
- Forecast browser checks passed for real API calculations, all supported horizon
  controls, 36 forecast months at 3 years, category changes, insufficient data,
  model information, stale/manual errors, recovery and desktop/mobile overflow.
  Evidence: `.tmp/predictive-browser/result.json` and screenshots.

The full regression exercises authentication/roles, burial applications and
verification, scheduling/assignment, cemetery inventory, map/layout data,
reports, archives, certificate review, analytics and provider mocks. The frontend
suite includes existing map/navigation utilities and dashboard behavior. This
does not establish production load capacity, field GPS accuracy, real SMS/email
delivery or real cloud-document retrieval. Shared Supabase access in this task
was read-only; no hosted deployment or database migration was performed.

Forecast tests cover empty/missing/invalid dates, confirmation/version guards,
labels, duplicates, zero bins, insufficient data, seasonal selection, metrics,
chronological separation, future leakage, baseline fallback, annual fallback,
all horizon lengths, nonnegative values, caching, deletion/version invalidation,
privacy, bounded queries, endpoint responses, missing schema and role permissions.
Frontend tests exercise actual effect callbacks for loading, malformed responses,
failure, stale data, abort and inactive state as well as chart coordinates and
the existing historical analytics rendering.

Commands from the project root, with a working Python environment and installed
project and test requirements:

```powershell
python -m pip install -r backend/requirements.txt -r backend/requirements-test.txt
python scripts/run_pytest_isolated_postgres.py
python scripts/run_pytest_isolated_postgres.py api/tests/test_cause_forecasting.py
cd frontend
node --test --test-reporter=spec
npm run build
cd ..
node scripts/test_cause_forecasting_browser.cjs
node scripts/test_cause_analytics_browser.cjs
```

The PostgreSQL runner defaults to PostgreSQL 17 tools on Windows. The browser
runner uses installed Chrome and defaults to this workstation's prepared portable
Python; set `GRAVETRAK_TEST_PYTHON` to a suitable interpreter elsewhere. The
existing historical browser script uses its documented portable interpreter path.
Browser scripts bind local ports 8021/5184/9356 and must run sequentially. They
temporarily build against `/api`; restore the normal frontend configuration with
`npm run build` afterward. Generated evidence is local and ignored by Git.

## 17. Step-by-step demonstration

1. Use the existing local setup and database. Review existing pending migrations
   with `python backend/manage.py showmigrations api --plan`. Apply migrations
   through the project's established database deployment process before reading
   certificate reviews. This implementation does not automatically modify the
   shared Supabase database. `START-SUPABASE.ps1` performs its existing preflight.
2. Start the backend/frontend using the existing launch scripts. Log in as a
   Mayor account with report capability.
3. Open Executive Dashboard and scroll through the existing Cause of Death
   Analytics charts to the new predictive section.
4. Choose all causes or an eligible category, then select a supported horizon.
   Explain the benchmark comparison, per-model MAE/RMSE/WAPE/MASE, final held-out
   block and estimated interval bands.
5. Show how a category with sparse history reports insufficient data. Explain
   that the saved, randomly assigned labels are included in the charts and support
   a demonstration of the feature. Medical reporting needs verified transcriptions.
6. For internal testing, run `python backend/manage.py generate_forecast_demo`
   to save a marked JSON fixture under `.tmp/`.

## 18. Likely panelist questions

**What exactly is being predicted?** Expected numbers of eligible application
records grouped by the deceased's death date, optionally by a confirmed underlying
cause label. This is not a prediction about a person or all Lucena deaths.

**Why not automatically use burial dates?** They measure a different event and
can lag death. A structured date of death already exists; invalid/missing dates
are excluded rather than silently replaced.

**Which model is best?** It depends on the series and horizon. Selection uses two
chronological validation folds and promotes a statistical model, ML model or
ensemble only when it beats the best benchmark there. The final block reports
held-out performance and does not select or replace the winner. The documented
shared demo data does not support a real-world performance claim.

**Why SARIMA but no Prophet or deep learning?** SARIMA is a small statsmodels
candidate with a compact AIC search. Prophet was not added; the scope only makes
it optional, and the implementation avoids an additional dependency. Deep
learning is unnecessary for this count series and is explicitly out of scope.

**How do you prevent leakage?** Each rolling fold trains exclusively on earlier
data. Two folds rank models; the final block is held out for reporting and is not
used to rank candidates, choose ensemble members or decide baseline fallback.

**What does MAE 2 mean?** On the specified held-out periods, the average absolute
count error was two records per observation. It is not 98% accuracy or a
confidence interval. This is an interpretation example, not a live result.

**Why WAPE rather than MAPE?** Individual zero actual counts make MAPE unstable
or undefined. WAPE uses the aggregate actual denominator and is explicitly
undefined if that denominator is zero.

**Why are some years unavailable?** Every horizon needs sufficient initial
training plus three horizon-length test blocks and recorded activity. The
module refuses to extrapolate beyond the evidence required by those rules.

**Are the shaded bands guarantees?** No. They are model-based or residual-bootstrap
estimates with explicit methods. Parameter uncertainty and changes in coverage
may not be captured, and the available history may not calibrate nominal coverage.

**Does a zero month prove no deaths occurred?** No. It means no matching records
in this database. Confirmation and capture completeness must be reviewed.

**Are synthetic test results proof of forecasting accuracy?** No. They verify
code and UI behavior only. Live performance needs real, reliable historical
records and future prospective evaluation.

**Did this change the mapping or burial workflow?** The feature adds read-only
analytics actions and a section in the existing Mayor dashboard. It adds no
workflow mutations or schema changes. Regression results define the tested scope.

## Changed-file inventory and dependencies

| File | Change |
| --- | --- |
| `backend/api/offices/mayor/cause_forecasting.py` | New reusable forecasting pipeline and cache |
| `backend/api/offices/mayor/cause_forecasting_engine.py` | Model-specific eligibility, rolling-origin validation, selection, MASE and final holdout |
| `backend/api/offices/mayor/cause_forecast_models.py` | Benchmarks, ETS, SARIMA, Poisson/NB GLM, random forest and estimated intervals |
| `backend/api/management/commands/generate_forecast_demo.py` | Writes a separate synthetic JSON fixture; performs no database writes |
| `backend/requirements.txt` | Adds NumPy, pandas, SciPy, scikit-learn and statsmodels |
| `backend/api/offices/mayor/views.py` | Three protected read-only actions and missing-schema response |
| `backend/api/tests/test_cause_forecasting.py` | Statistical, cleaning, API, access and cache tests |
| `backend/api/tests/test_title_case.py` | Repair an existing test's stale path to the moved shared fixture |
| `frontend/src/api.js` | Authenticated forecast fetch helper |
| `frontend/src/components/admin/mayor/CauseOfDeathAnalytics.jsx` | Mount predictive section within existing page |
| `frontend/src/components/admin/mayor/CauseOfDeathPredictiveAnalytics.jsx` | Filters, chart, cards, model details, warnings and request states |
| `frontend/src/components/admin/mayor/CauseOfDeathPredictiveAnalytics.css` | Responsive styling consistent with Mayor analytics |
| `frontend/src/utils/cmo/causeForecast.js` | Presentation/response helpers; no forecasting in React |
| `frontend/src/utils/cmo/causeForecast.test.js` | Chart and actual loading-effect tests |
| `frontend/src/components/admin/mayor/CauseOfDeathPredictiveAnalytics.css` | Comparison table, interval legend and synthetic-scenario presentation |
| `frontend/src/utils/cmo/causeAnalytics.test.js` | Isolate new child while preserving historical chart tests |
| `scripts/cause_analytics_browser_server.py` | Opt-in long history confined to disposable browser fixture |
| `scripts/test_cause_analytics_browser.cjs` | Scope the existing monthly-table assertion to its original table |
| `scripts/test_cause_forecasting_browser.cjs` | New end-to-end predictive checks and screenshots |
| `PREDICTIVE_ANALYTICS_DOCUMENTATION.md` | Methodology, actual readiness, tests and defense guide |

Runtime dependencies added: NumPy, pandas, SciPy, scikit-learn and statsmodels.
No Prophet or deep-learning dependency is used. There are no database migrations,
forecast tables or persisted fitted models.

## Method references

The method and validation choices follow the definitions of simple forecasting
methods and chronological evaluation in Hyndman and Athanasopoulos,
[Forecasting: Principles and Practice, chapter 5](https://otexts.com/fpp3/toolbox.html),
and level smoothing in [chapter 8](https://otexts.com/fpp3/expsmooth.html).
The sample-size/activity thresholds above are GraveTrak implementation policy,
not thresholds asserted by that textbook. Server caching uses
[Django's cache framework](https://docs.djangoproject.com/en/4.2/topics/cache/).
