import { useEffect, useId, useRef, useState } from 'react';
import { fetchCauseOfDeathForecast } from '../../../api.js';
import { watchCauseAnalytics } from '../../../utils/cmo/causeAnalyticsUpdates.js';
import { forecastChartData, forecastCount as count, validateForecastResponse } from '../../../utils/cmo/causeForecast.js';
import './CauseOfDeathPredictiveAnalytics.css';

function ForecastChart({ data }) {
  const id = useId(), scroll = useRef(null), plot = forecastChartData(data);
  const axisWidth = 60;
  const ticks = [0, .25, .5, .75, 1].map(fraction => {
    const value = plot.maximum * fraction;
    return { value, y: plot.y(value) };
  });
  useEffect(() => {
    const node = scroll.current;
    if (!node) return;
    const latest = () => { node.scrollLeft = node.scrollWidth; };
    latest();
    const observer = new ResizeObserver(latest);
    observer.observe(node);
    return () => observer.disconnect();
  }, [data]);

  return <article className="ca-chart-card cf-chart">
    <header><h3>Historical vs forecast recorded applications</h3>
      <p>{data.frequency === 'monthly' ? 'Monthly' : 'Annual'} counts by date of death - {data.cause ? data.cause.toUpperCase() : 'All recorded causes'}</p></header>
    <div className="cf-legend" aria-label="Chart legend">
      <span><i className="cf-legend-actual" />Historical records</span>
      <span><i className="cf-legend-forecast" />Forecast estimate</span>
      <span><i className="cf-legend-band80" />Estimated 80% interval</span>
      <span><i className="cf-legend-band95" />Estimated 95% interval</span>
    </div>
    <div className="cf-chart-layout">
      <svg className="cf-chart-axis" width={axisWidth} height={plot.height} aria-hidden="true">
        {ticks.map(({ value, y }) => <text key={value} x={axisWidth - 7} y={y + 4} textAnchor="end">{count(value)}</text>)}
      </svg>
      <div className="cf-chart-scroll" ref={scroll} tabIndex={0} role="region" aria-label="Scrollable historical and forecast chart">
        <svg className="cf-chart-plot" viewBox={`0 0 ${plot.width} ${plot.height}`} height={plot.height}
          preserveAspectRatio="xMinYMin meet" style={{ minWidth: plot.width }} role="img" aria-labelledby={`${id}-title ${id}-desc`}>
          <title id={`${id}-title`}>Recorded application forecast</title>
          <desc id={`${id}-desc`}>Solid blue is recorded history. Dashed purple is the estimate. Shaded bands show estimated 80% and 95% prediction intervals. Exact estimates and interval bounds are in the table below.</desc>
          {ticks.map(({ value, y }) => <line key={value} x1="0" x2={plot.width - 30} y1={y} y2={y} stroke="var(--border, #dbe3ed)" />)}
          {plot.transition !== null && <>
            <rect x={plot.transition} y="15" width={plot.width - plot.transition - 20} height="210" fill="#8b64b0" opacity=".035" />
            <line x1={plot.transition} x2={plot.transition} y1="15" y2="230" stroke="#8b64b0" strokeDasharray="3 4" />
            <text x={plot.transition + 8} y="13">Forecast begins</text>
          </>}
          <path d={plot.interval95Path} fill="#8b64b0" opacity=".12" />
          <path d={plot.interval80Path} fill="#8b64b0" opacity=".22" />
          <path d={plot.actualPath} fill="none" stroke="#1687c9" strokeWidth="2.5" />
          <path d={plot.forecastPath} fill="none" stroke="#8b64b0" strokeWidth="2.5" strokeDasharray="7 5" />
          {plot.rows.map((row, index) => <g key={row.period}>
            <circle cx={plot.x(index)} cy={plot.y(row.value)} r="3" fill={row.predicted ? '#8b64b0' : '#1687c9'}>
              <title>{row.predicted
                ? `${row.period}: ${count(row.value)} estimated. 80%: ${count(row.lower_80)} to ${count(row.upper_80)}. 95%: ${count(row.lower_95)} to ${count(row.upper_95)}.`
                : `${row.period}: ${count(row.value)} recorded.`}</title>
            </circle>
            {(index % Math.max(1, Math.ceil(plot.rows.length / 16)) === 0 || index === plot.rows.length - 1)
              && <text x={plot.x(index)} y="250" textAnchor="middle">{row.period}</text>}
          </g>)}
        </svg>
      </div>
    </div>
    <p className="ca-chart-footer">Intervals are estimates, not guarantees. {data.prediction_intervals.method}. {data.prediction_intervals.reason}</p>
    <details className="ca-monthly-data">
      <summary>View history, forecasts, and interval bounds</summary>
      <div className="ca-table-scroll"><table>
        <caption>Recorded and forecast counts - {data.frequency}</caption>
        <thead><tr><th>Period</th><th>Type</th><th>Count</th><th>80% lower</th><th>80% upper</th><th>95% lower</th><th>95% upper</th></tr></thead>
        <tbody>{plot.rows.map(row => <tr key={row.period}>
          <th scope="row">{row.period}</th><td>{row.predicted ? 'Forecast' : 'Historical'}</td><td>{count(row.value)}</td>
          <td>{row.predicted ? count(row.lower_80) : '-'}</td><td>{row.predicted ? count(row.upper_80) : '-'}</td>
          <td>{row.predicted ? count(row.lower_95) : '-'}</td><td>{row.predicted ? count(row.upper_95) : '-'}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    {data.prediction_intervals.cumulative_by_year?.length > 0 && <details className="ca-monthly-data">
      <summary>View cumulative estimates and intervals</summary>
      <div className="ca-table-scroll"><table>
        <caption>Estimated application totals through each forecast year</caption>
        <thead><tr><th>Through</th><th>Estimate</th><th>80% interval</th><th>95% interval</th></tr></thead>
        <tbody>{data.prediction_intervals.cumulative_by_year.map(row => <tr key={row.years}>
          <th scope="row">{row.end_period}</th><td>{count(row.value)}</td>
          <td>{count(row.lower_80)} to {count(row.upper_80)}</td>
          <td>{count(row.lower_95)} to {count(row.upper_95)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>}
  </article>;
}

function metric(value) {
  return value === null || value === undefined ? 'Not available' : count(value);
}

function ModelValidation({ data }) {
  const validation = data.model.validation;
  const final = validation.final_test;
  const coverage = value => value == null ? 'not available' : `${count(value * 100)}%`;
  return <details className="ca-monthly-data cf-model-info" open>
    <summary>Model validation</summary>
    <p>{data.model.configuration ? 'ETS stands for Error, Trend, and Seasonality. The configuration specifies which components are fitted. ' : ''}{data.model.description}</p>
    <p>Complete history: {data.training.start} to {data.training.end} ({data.training.observations} periods).</p>
    <p>{validation.method}</p>
    <div className="cf-validation-summary">
      <strong>Final historical test: {final.start} to {final.end}</strong>
      <span>{final.observations} periods. The average absolute error (MAE) was {metric(validation.metrics.mae)} applications per period.</span>
      <span>RMSE {metric(validation.metrics.rmse)}, WAPE {validation.metrics.wape_percentage == null ? 'not available' : `${count(validation.metrics.wape_percentage)}%`}, MASE {metric(validation.metrics.mase)}.</span>
      {validation.metrics.bias != null && <span>Average forecast bias {metric(validation.metrics.bias)}. Total forecast minus recorded total {metric(validation.metrics.cumulative_error)}.</span>}
      {final.coverage_80 != null && <span>Observed coverage in this test was {coverage(final.coverage_80)} for the 80% band and {coverage(final.coverage_95)} for the 95% band.</span>}
      <span>{validation.caveat}</span>
    </div>
    {data.model_readiness[0] && <p>This forecast period requires {data.model_readiness[0].required_observations} complete observations for training and testing.</p>}
    <details><summary>Historical yearly counts and data quality</summary>
      <div className="ca-table-scroll"><table><caption>Eligible recorded applications - partial years are excluded from model fitting</caption>
        <thead><tr><th>Death year</th><th>Count</th><th>Year-over-year change</th></tr></thead>
        <tbody>{data.history.yearly.map(row => <tr key={row.period}><th scope="row">{row.period}{row.partial ? ' (partial)' : ''}</th><td>{row.total}</td><td>{row.yoy_change_percentage === null ? 'Not comparable' : `${row.yoy_change_percentage}%`}</td></tr>)}</tbody>
      </table></div>
      <dl className="cf-metrics">{Object.entries(data.history.quality).map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{value}</dd></div>)}</dl>
    </details>
    <p>Forecast generated: {new Intl.DateTimeFormat('en', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.generated_at))} (Asia/Manila). Results are cached for up to five minutes; aggregate changes invalidate the cache on the next refresh.</p>
  </details>;
}

export function ForecastContent({ data }) {
  const ready = data.status === 'ok';
  return <>
    {ready ? <>
      <div className="ca-summary cf-summary">
        <article><span>Forecasted Recorded Applications</span><strong>{count(data.summary.forecasted_recorded_applications)}</strong><p>Estimated total over {data.horizon} year{data.horizon === 1 ? '' : 's'} - selected series</p></article>
        <article><span>Forecasted leading cause</span><strong className="cf-text-value">{data.leading_cause?.label || 'Insufficient category data'}</strong><p>{data.leading_cause?.scope || 'No category has enough history to rank.'}</p></article>
        <article><span>Estimated applications in first forecast {data.frequency === 'monthly' ? 'month' : 'year'}</span><strong>{count(data.forecast[0]?.value)}</strong><p>{data.forecast[0]?.period}</p></article>
        <article><span>Forecasting model</span><strong className="cf-text-value">{data.model.configuration || data.model.name}</strong><p>{data.model.configuration ? 'Additive exponential smoothing' : data.model.description}</p></article>
      </div>
      <p className="cf-explanation">{data.message}</p>
      <ForecastChart data={data} />
      <ModelValidation data={data} />
    </> : <div className="ca-empty-notice" role="status">
      <strong>{data.status === 'model_unavailable' ? 'Forecast unavailable for the configured model.'
        : data.status === 'unsupported_horizon' ? 'This forecast period is not supported.'
          : 'Insufficient historical data for a validated forecast.'}</strong>
      <span>{data.message}</span>
      <span>{count(data.history.quality.eligible_records || 0)} eligible applications. {count(data.history.quality.confirmed || 0)} have a cause label that meets the analytics criteria.</span>
      <span>{data.readiness.monthly.observations} complete monthly observations; {data.readiness.annual.observations} complete annual observations in this record window.</span>
    </div>}
    <details className="ca-monthly-data cf-limitations" open><summary>Forecast limitations and responsible interpretation</summary><ul>{data.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></details>
  </>;
}

export default function CauseOfDeathPredictiveAnalytics({ active = true, refreshKey = 0 }) {
  const id = useId(), [cause, setCause] = useState(''), [horizon, setHorizon] = useState(1);
  const [data, setData] = useState(null), [options, setOptions] = useState([]), [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [stale, setStale] = useState('');
  useEffect(() => {
    if (!active) return;
    return watchCauseAnalytics({
      load: signal => fetchCauseOfDeathForecast({ cause, horizon }, signal),
      onStart: background => { if (!background) { setLoading(true); setData(null); setError(''); setStale(''); } },
      onData: result => { validateForecastResponse(result); setData(result); setOptions(result.options.causes); setError(''); setStale(''); },
      onError: (failure, background) => { if (background) setStale(failure.message); else setError(failure.message || 'Unable to load forecasts.'); },
      onSettled: () => setLoading(false),
    });
  }, [active, cause, horizon, reload, refreshKey]);
  const causes = [...options];
  if (cause && !causes.some(row => row.key === cause)) causes.push({ key: cause, label: cause.toUpperCase() });

  return <section className="cause-forecast" aria-labelledby={`${id}-title`} aria-busy={loading}>
    <header className="ca-section-header"><div>
      <span className="ca-eyebrow">PROJECTED CAUSE-OF-DEATH TRENDS</span>
      <h2 id={`${id}-title`}>Cause of Death Predictive Analytics</h2>
      <p>Forecasts of recorded cemetery applications - estimates by date of death</p>
    </div><div className="cf-header-actions">
      <button className="btn btn-ghost" type="button" disabled={loading} onClick={() => setReload(value => value + 1)}>Refresh forecasts</button>
    </div></header>
    <div className="ca-scope-note"><strong>Estimates of recorded application counts, not citywide mortality or individual risk.</strong>
      <span>Uses the available historical record window. Historical date, age and sex filters above do not limit model training. Potential duplicates are excluded and may make counts differ.</span>
    </div>
    {data?.provenance?.is_synthetic && <div className="cf-synthetic-banner" role="alert">
      <strong>SYNTHETIC DEMO SCENARIO - NOT REAL CEMETERY DATA</strong>
      <span>Generated in memory for demonstration. It never reads or writes application records.</span>
    </div>}
    {!data?.provenance?.is_synthetic && data?.history?.quality?.synthetic_demo_records > 0 && <div className="ca-scope-note" role="note">
      <strong>Database history includes randomly assigned cause labels</strong>
      <span>{count(data.history.quality.synthetic_demo_records)} eligible applications have saved, randomly assigned labels. Category forecasts may include these labels. Their accuracy has yet to be independently validated against medically verified records.</span>
    </div>}
    <div className="cf-filters">
      <label htmlFor={`${id}-cause`}>Forecast category<select id={`${id}-cause`} value={cause} onChange={event => { setCause(event.target.value); setHorizon(1); }}>
        <option value="">All recorded causes</option>{causes.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
      </select></label>
      <label htmlFor={`${id}-horizon`}>Forecast period<select id={`${id}-horizon`} value={horizon} disabled={!data?.supported_horizons.length} onChange={event => setHorizon(Number(event.target.value))}>
        {[1, 2, 3].map(years => <option key={years} value={years} disabled={!!data && !data.supported_horizons.includes(years)}>
          Next {years} year{years === 1 ? '' : 's'}{data && !data.supported_horizons.includes(years) ? ' - insufficient history' : ''}
        </option>)}
      </select></label>
    </div>
    {stale && data && <p className="ca-stale-note" role="alert">Forecast update failed: {stale} Showing the last loaded forecast. <button type="button" onClick={() => setReload(value => value + 1)}>Retry forecast update</button></p>}
    {error ? <div className="ca-load-state ca-error" role="alert"><p>{error}</p><button className="btn btn-ghost" type="button" onClick={() => setReload(value => value + 1)}>Retry forecasts</button></div>
      : loading ? <p className="ca-load-state" role="status">Loading predictive analytics...</p> : data && <ForecastContent data={data} />}
  </section>;
}
