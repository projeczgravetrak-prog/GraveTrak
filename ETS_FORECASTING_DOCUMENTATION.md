# GraveTrak ETS Forecasting Documentation

**Evaluation date:** 29 November 2026 (Asia/Manila)  
**Production status:** ETS(A,Ad,N) is enabled by default because the requested damped-trend configuration was selected. It did not meet the pre-set accuracy rule and should not be described as more accurate than Moving Average based on this evaluation.

## 1. Purpose and forecast scope

GraveTrak estimates future counts of eligible burial-assistance application records using the deceased person's date of death. It supports the total eligible-application series and cause-of-death series with enough complete observations. It does not forecast every death in Lucena, population mortality, disease outbreaks, an individual's health risk, or a future medical diagnosis.

Monthly forecasts are preferred. Annual observations are available when monthly history cannot support the requested horizon. The UI reports the selected frequency, observations, model, horizon, point estimates, historical validation metrics, and estimated prediction intervals. The prediction chart and tables are serialized from backend results; React does not invent forecast values.

## 2. What ETS means

ETS means **Error, Trend, and Seasonality**. It describes the components represented in an exponential-smoothing model:

- **Error** describes the difference between an observed count and the model's one-step estimate.
- **Trend** describes a continuing increase or decrease in the underlying level.
- **Seasonality** represents a repeating pattern such as a month-of-year cycle.

The letters in `ETS(A,Ad,N)` specify additive error, damped additive trend, and no seasonal component. Additive models are used because these series can include zero counts. The implementation never uses multiplicative ETS components.

The candidate configurations are:

| Configuration | Error | Trend | Seasonality | Monthly minimum |
| --- | --- | --- | --- | ---: |
| `ETS(A,N,N)` | Additive | None | None | 24 periods |
| `ETS(A,A,N)` | Additive | Additive, undamped | None | 24 periods |
| `ETS(A,Ad,N)` | Additive | Additive, damped | None | 24 periods |
| `ETS(A,Ad,A)` | Additive | Additive, damped | Additive, period 12 | 36 periods |

Annual minimums are 5 periods for `ETS(A,N,N)` and 7 for either trend model. A seasonal monthly configuration uses an explicit nonseasonal `ETS(A,Ad,N)` fallback for annual observations. In the live comparison, the seasonal model could not complete every early selection task at a three-year horizon, so it was not eligible to be considered for production selection.

## 3. Damped additive trend formulation

The preferred candidate in the original upgrade brief was `ETS(A,Ad,N)`. Its components can be written as:

```text
y[t]       = level[t-1] + phi * trend[t-1] + error[t]
level[t]   = level[t-1] + phi * trend[t-1] + alpha * error[t]
trend[t]   = phi * trend[t-1] + beta * error[t]
```

Here, `alpha` updates the level, `beta` updates the trend, and `phi` dampens the trend. With `0 < phi < 1`, each future step carries less of the estimated trend than the previous step. The point forecast is:

```text
forecast[t+h] = level[t] + (phi + phi^2 + ... + phi^h) * trend[t]
```

This model has no seasonal component. A visibly changing forecast line is not evidence by itself that a model is accurate. The model must earn selection through historical validation.

The code also compares `ETS(A,N,N)`, whose level is updated using recent errors but which has no trend or seasonality. It produced the lowest selection MASE among the full-cohort monthly ETS candidates in this evaluation. That selection result did not carry through to the later test period.

## 4. Database inputs and preparation

The forecast reads existing GraveTrak records. No new forecast table or database migration is required.

| Existing data | Use |
| --- | --- |
| `BurialApplication.status` | Exclude cancelled and rejected applications. |
| `BurialApplication.deceased_date_of_death` | Assign each eligible application to its month and year. No burial or approval date replaces it. |
| `BurialApplication.created_at` and `submitted_at` | Restrict timestamp-aware sensitivity snapshots to records present before an evaluation origin. |
| Current death-certificate document and file version | Ensure a cause review refers to the currently uploaded certificate. |
| `DeathCertificateReview.cause_of_death`, `verified_at`, `document_version` | Include a category label only when staff confirmed a non-placeholder cause for the current certificate version. |
| `DeathCertificateReview.scan_message` | Identify cause labels marked as demonstration data for the dashboard disclosure and the report. |
| `StatusAuditLog` status and change timestamp | Reconstruct recorded application status at historical forecast origins where audit events exist. |

The analytical unit is an application record. Invalid or missing death dates, future dates, dates outside the analysis window, closed applications, and possible duplicate identities are excluded according to the existing analytics rules. Unconfirmed or unknown causes still contribute to the all-application total, but not to a cause-specific series. Personal names, birth dates, and document contents are not model inputs or forecast API outputs.

Complete monthly bins are ordered chronologically. A zero in a complete bin means that the current eligible database query found no matching application in that bin. The earliest and current partial periods are excluded from fitting. Where a cause label was not yet known at an earlier origin, that leading history is treated as unavailable rather than backfilled as a zero. The report preserves source counts and availability checks.

The forecasts use only past counts available at each training origin. MASE uses a scale computed from that training prefix only. No randomized train/test split is used.

### Timestamp-restricted sensitivity check

The comparison reconstructs an approximate historical view from currently surviving applications, creation/submission timestamps, status audit events, and current cause-review timestamps. It filters records and labels that were not yet available by the start of each test period. This reduces known future-information leakage.

It is not a complete historical database snapshot. Deleted records, missing timestamps, old versions of a cause label, and status changes without audit events cannot be recovered. The final metrics are therefore labelled retrospective, including the timestamp-restricted sensitivity results.

## 5. Minimum history and forecast horizons

The model minimum is separate from the data-density checks. A validated horizon also needs three ordered forecast blocks: a model-selection block, a calibration block, and a later final-test block. For a horizon of `h` years, a monthly test block contains `12 × h` observations, while an annual block contains `h` observations.

For the Moving Average benchmark, the model minimum is 24 monthly or 5 annual observations. Together with the three test blocks, its minimums are 60, 96, and 132 complete months and 8, 11, and 14 complete years for 1-, 2-, and 3-year forecasts.

For configured `ETS(A,Ad,N)`, the model minimum is 24 monthly or 7 annual training observations. Together with the three test blocks, it requires 60, 96, and 132 complete months and 10, 13, and 16 complete years for 1-, 2-, and 3-year forecasts. `ETS(A,N,N)` needs 24 monthly or 5 annual training observations. `ETS(A,Ad,A)` needs 36 monthly training observations and has no direct annual seasonal fit; its documented annual fallback uses `ETS(A,Ad,N)`. Additional activity checks require enough nonzero history and recent activity. If history or a model fit is inadequate, the API returns an unavailable status rather than fabricating values or silently labelling a substitute model as ETS.

## 6. ETS fitting, safeguards, and outputs

`statsmodels.tsa.exponential_smoothing.ets.ETSModel` estimates additive ETS parameters from each supplied training series. The current evaluator reports runtime version `statsmodels 0.15.0`. It tries estimated initialization and, if optimization does not converge, retries with heuristic initialization for the same model. It checks convergence warnings, the optimizer's convergence flag, finite likelihood/variance/parameters, and smoothing/damping parameter bounds. A failure makes that candidate unavailable.

For a constant series, the exact constant is returned without inventing a trend. Sparse histories, missing values, negative counts, invalid estimates, and non-finite simulations are rejected. Forecast estimates and simulated values are floored at zero because a count cannot be negative. Decimal estimates are retained internally; displayed values are rounded for presentation. Cumulative point estimates are summed from unrounded values.

The model-info response and chart expose the actual production model. The configured ETS model is identified by its exact configuration. ETS fitting failure never silently falls back to Moving Average.

## 7. Backtest design and metrics

The live study compares Moving Average, Naive, Seasonal Naive where supported, and the four ETS configurations. The compared models use the same eligible series, chronological targets, horizons, and preprocessing. Training prefixes expand as origins move forward.

For monthly data, the study has 15 tasks: five series (all eligible applications plus four supported cause categories) at each of three forecast horizons. It uses three ordered origins per task: one selection origin, one separate calibration origin, and one later final-test origin. Each target block is 12, 24, or 36 months, according to the task horizon. The blocks do not overlap. Because the 36-month task has only three long test windows, evidence at that horizon remains limited. The five eligible annual tasks are one-year forecasts; the current ten-year annual history cannot support longer validated annual horizons under the three-block rule.

The study uses an equal-weight macro average across eligible series-by-horizon tasks:

- **MAE:** average absolute forecast error, measured in application counts per period.
- **RMSE:** square root of average squared error; larger misses count more heavily.
- **WAPE:** sum of absolute errors divided by sum of actual counts, expressed as a percentage. It is undefined if actual totals are zero.
- **MASE:** MAE divided by the mean absolute one-step change in that task's training-only history. Values below 1 beat that training naïve scale; zero denominators are reported unavailable.
- **Bias:** mean forecast minus actual count. Negative values indicate underforecasting.
- **Cumulative error:** the sum of forecast minus actual across the target block.
- **Interval coverage:** the share of held-out observations inside the estimated 80% or 95% band; cumulative coverage checks whether the held-out block's total is within the simulated cumulative band.

One five-percent MASE gain was set as the pre-comparison activation margin. For an ETS candidate to meet that accuracy rule, its selection-period MASE had to improve at least 5% over paired Moving Average, its final-test MASE had to improve at least 5%, and its timestamp-restricted final MASE also had to improve at least 5%. A candidate had to complete all 15 monthly selection tasks. The requested damped-trend ETS(A,Ad,N) did not meet the rule; it is enabled by explicit product preference, and the resulting choice is not evidence of superior accuracy.

## 8. Current shared-data snapshot and actual comparison

The read-only study ran on 29 November 2026 against the configured shared dataset. The observed data were:

| Measure | Value |
| --- | ---: |
| Source application rows | 1,984 |
| Eligible applications | 1,957 |
| Complete monthly observations | 141 (February 2015–October 2026) |
| Complete annual observations | 10 |
| Eligible rows with cause labels marked as random demonstration data | 1,922 |
| Monthly comparison tasks | 15 |
| Annual comparison tasks | 5 (one-year only) |

The report contains all per-series, per-horizon metrics for each evaluated model in [`docs/ets_forecast_comparison.json`](docs/ets_forecast_comparison.json). Results are retrospective, and category scores are especially limited by the demonstration labels.

### Monthly aggregate results

Values below are equal-weight task averages over the eligible monthly series/horizons. The selection MASE is used to compare candidates; final-test metrics measure the later period. The paired Moving Average baseline for each ETS row uses the same tasks as that candidate.

| Model | Selection MASE | Final MASE | Final MAE | Final RMSE | Final WAPE | Final bias | Point coverage 80% / 95% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Moving Average | 0.748 | 1.613 | 2.368 | 2.90 | 28.33% | -0.556 | 95.4% / 99.3% |
| Naive | 0.816 | 2.137 | 3.356 | 3.94 | 36.30% | -2.362 | 93.1% / 98.6% |
| Seasonal Naive | 0.864 | 2.342 | 3.458 | 4.20 | 40.96% | -0.556 | 94.6% / 99.4% |
| ETS(A,N,N) | **0.732** | 1.781 | 2.793 | 3.33 | 29.37% | -1.541 | 94.0% / 99.7% |
| ETS(A,A,N) | 0.795 | 1.761 | 2.647 | 3.18 | 29.94% | -0.687 | 93.6% / 99.5% |
| ETS(A,Ad,N) | 0.746 | 1.832 | 2.837 | 3.37 | 30.23% | -1.407 | 93.6% / 99.5% |
| ETS(A,Ad,A) | 0.813* | 1.857 | 2.827 | 3.38 | 31.28% | -1.134 | 94.0% / 100.0% |

`ETS(A,N,N)` had the best monthly ETS selection score, with about a **2.0%** MASE gain over its paired Moving Average tasks. In the later retrospective final test, its MASE was about **10.4% worse** than paired Moving Average. Its timestamp-restricted final result was also about **10.0% worse**. `ETS(A,Ad,N)`, the originally preferred damped-trend candidate, had about **13.6% worse** final MASE than its paired Moving Average tasks. No ETS reached the 5% gain in both the selection and final periods.

`*` Seasonal ETS completed 10 of 15 selection tasks. At the earliest origin for the three-year horizon, it did not meet its 36-month training minimum. Its final-test summary is based on all 15 final tasks, but its selection score is not a complete-cohort score and it was not eligible for activation.

For a category/horizon view, these are final-test MASE values for Moving Average, the best-selection ETS candidate, and the preferred damped-trend ETS candidate:

| Series | Horizon | Moving Average | ETS(A,N,N) | ETS(A,Ad,N) |
| --- | ---: | ---: | ---: | ---: |
| All recorded applications | 1 year | 1.479 | 1.750 | 1.750 |
| All recorded applications | 2 years | 1.696 | 3.126 | 3.123 |
| All recorded applications | 3 years | 2.217 | 3.533 | 3.531 |
| Pneumonia | 1 year | 0.917 | 0.901 | 0.931 |
| Pneumonia | 2 years | 1.136 | 1.021 | 1.043 |
| Pneumonia | 3 years | 1.159 | 1.174 | 1.199 |
| Ischemic heart disease | 1 year | 1.361 | 1.396 | 1.348 |
| Ischemic heart disease | 2 years | 1.561 | 1.592 | 1.551 |
| Ischemic heart disease | 3 years | 1.590 | 1.587 | 1.598 |
| Stroke | 1 year | 1.093 | 0.781 | 0.781 |
| Stroke | 2 years | 1.570 | 1.721 | 1.721 |
| Stroke | 3 years | 1.504 | 1.500 | 1.500 |
| Diabetes mellitus | 1 year | 1.764 | 1.697 | 1.690 |
| Diabetes mellitus | 2 years | 2.244 | 2.213 | 3.003 |
| Diabetes mellitus | 3 years | 2.902 | 2.720 | 2.712 |

No ETS configuration wins consistently across all categories and horizons. For example, ETS(A,Ad,N) beats Moving Average on some individual rows and loses on others. ETS(A,Ad,N) is the single configured production model because it was the preferred configuration in the request, not because it won consistently across the comparison.

### Annual fallback results

The annual comparison has only five one-year tasks: the total and four cause series. ETS(A,N,N) had lower final MASE (1.218) than Moving Average (2.040), but this result comes from a small annual cohort and does not offset its poorer monthly performance. Naive had annual final MASE 1.145. The annual scores are too limited to support a claim that one model is universally superior.

### Prediction intervals

The live monthly final-test macro coverage was 95.4%/99.3% for Moving Average and 94.0%/99.7% for ETS(A,N,N), against nominal 80%/95% bands. Cumulative 80%/95% coverage was 100%/100% for Moving Average and 93.3%/100% for ETS(A,N,N). The high pointwise coverage indicates conservative, relatively broad bands in this comparison; it does not establish future coverage guarantees.

For ETS, GraveTrak simulates 1,200 joint paths from the fitted additive state-space model using the fitted innovation variance. Separate 80% and 95% path inflations are estimated from the middle chronological calibration block. If there are not enough calibration observations for a finite-sample 95% adjustment, the unadjusted fitted 95% band is retained and the response says calibration was insufficient. Forecast paths are floored at zero. Cumulative bounds are quantiles of each joint path's cumulative sum; monthly lower and upper limits are never added together to make annual totals. Parameter uncertainty and changes in record coverage are not fully represented.

## 9. Production selection and activation

The current production default is **ETS(A,Ad,N)**, also known as `ets_aadn`. It estimates an additive damped trend without a seasonal component. The trend effect gradually fades farther across the horizon; if the fitted trend is close to zero, the point forecast can still be level. A non-flat line is not an accuracy requirement.

ETS fitting, configurations, interval generation, API serialization, dashboard display, backtesting, and the comparison report are implemented. The active model is controlled by `GRAVETRAK_FORECAST_MODEL`, whose repository default is `ets_aadn`. It can be configured to another supported ETS key or Moving Average. The setting is fixed across all series and horizons in a running deployment. No automatic per-category model switching occurs, and a failed ETS fit returns an unavailable response rather than being relabelled as another model.

No database records or schema were changed during the study. Re-run the read-only comparison after the dataset has materially changed:

```powershell
.\.venv-tests\Scripts\python.exe backend/manage.py evaluate_cause_ets --output docs/ets_forecast_comparison.json
```

## 10. Data quality and interpretation limits

The shared snapshot has 1,922 eligible application rows carrying randomly assigned demonstration cause labels. Category forecasts and category-specific accuracy estimates therefore must not be presented as medical findings or validated cause-of-death forecasts. A dashboard disclosure reports this data origin. The analytics count GraveTrak records and may differ from cemetery-wide mortality counts because application coverage and completeness are unknown.

The report is based on one current database snapshot and three historical target blocks per eligible series/horizon. Horizons overlap across the total and cause-specific series, as those categories are part of the total. Twelve-, 24-, and 36-month results have limited independent evidence, especially the three-year horizon. Structural changes in applications, policy, record entry, and population coverage can invalidate historical relationships. Prediction intervals are estimates, not guarantees.

## 11. Capstone defense questions and evidence-based answers

**What does GraveTrak predict?**  
It estimates how many eligible burial-assistance application records may be recorded in future periods, grouped by the deceased's date of death. It does not predict all deaths or a person's cause of death.

**Why activate ETS when it did not pass the accuracy rule?**  
The requested damped-trend configuration ETS(A,Ad,N) was explicitly selected. Its final monthly MASE was 1.832, about 13.6% worse than its paired Moving Average baseline. The deployment choice follows the requested model preference; it is not a claim that ETS improved accuracy.

**Does the damped trend mean ETS is more accurate?**  
No. Model complexity and chart shape do not establish better forecasts. ETS(A,Ad,N) had a higher final monthly MASE than its paired Moving Average baseline (1.832 versus 1.613), and its timestamp-restricted comparison also lost. ETS(A,N,N) had the best ETS selection score, but the preferred damped-trend configuration is the requested production choice.

**What does the seasonal model assume?**  
ETS(A,Ad,A) estimates an additive repeating 12-month seasonal pattern. It does not run when there is not enough history. Its annual fallback is the explicitly nonseasonal ETS(A,Ad,N). The evaluation did not find enough consistent evidence to activate seasonality.

**Are the category accuracy scores medically meaningful?**  
No. The shared snapshot includes 1,922 rows with random demonstration cause labels. Those results demonstrate the software's calculations on saved data, not medically validated forecasting accuracy.

**Why are intervals shown, and do they guarantee the future count will be inside them?**  
Intervals communicate estimated uncertainty based on simulated forecast paths and historical calibration errors. Held-out coverage is measured and disclosed. The data are limited and record coverage may change, so the intervals are not guarantees.

**What does the comparison say about accuracy?**  
Across the 15 eligible monthly series/horizon tasks, Moving Average had final macro MASE 1.613, compared with 1.832 for ETS(A,Ad,N). ETS(A,Ad,N) also lost on the timestamp-restricted final comparison and did not meet the pre-set 5% improvement rule. Its activation reflects the requested model choice, not an accuracy advantage.

## 12. Verification record

- The read-only shared-database comparison completed on 29 November 2026 and wrote [`docs/ets_forecast_comparison.json`](docs/ets_forecast_comparison.json). It did not write application, document, or review rows.
- The focused backend forecast suite passed 68 tests against disposable local PostgreSQL.
- The full backend suite passed **676 tests** against disposable local PostgreSQL, with one test-runner warning and no failures. The detailed report is [`docs/testing/2026-11-29-224851/pytest-report.html`](docs/testing/2026-11-29-224851/pytest-report.html).
- The frontend suite passed **453 tests**.
- The Vite production build completed. Vite reported the existing large-chunk advisory for bundles above 500 kB.
- The browser workflow passed in Moving Average and the selected ETS(A,Ad,N) mode. It checked chart rendering, one-/two-/three-year controls, category selection, insufficient-data handling, validation metrics, retry states, and desktop/mobile layout. It used explicitly synthetic rows in a disposable SQLite fixture, never the shared application database. Results: [Moving Average](.tmp/predictive-browser/result-moving_average.json) and [ETS(A,Ad,N)](.tmp/predictive-browser/result-ets_aadn.json).
- No forecasting migration or shared-record change was made.

## 13. References

- Hyndman, R. J., & Athanasopoulos, G. *Forecasting: Principles and Practice*, 3rd edition, Chapter 8, Exponential Smoothing. [Online textbook](https://otexts.com/fpp3/expsmooth.html).
- Hyndman, R. J., & Athanasopoulos, G. *Forecasting: Principles and Practice*, Chapter 5, forecast evaluation and time-series cross-validation. [The forecaster's toolbox](https://otexts.com/fpp3/toolbox.html).
- statsmodels. `ETSModel` API reference, additive/multiplicative error, trend, damping, seasonality, and fitting options. [Official documentation](https://www.statsmodels.org/stable/generated/statsmodels.tsa.exponential_smoothing.ets.ETSModel.html).
- statsmodels. `ETSResults.simulate` API reference, joint state-space simulation, repetitions, and supplied random errors. [Official documentation](https://www.statsmodels.org/stable/generated/statsmodels.tsa.exponential_smoothing.ets.ETSResults.simulate.html).
