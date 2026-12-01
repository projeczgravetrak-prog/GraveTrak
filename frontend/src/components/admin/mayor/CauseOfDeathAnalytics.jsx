import { useEffect, useId, useRef, useState } from 'react';
import { fetchCauseOfDeathAnalytics } from '../../../api.js';
import { CAUSE_SEX_COLORS, causePeriodLabel, causeTrendData, causeYearRange, causeTenYearRange, initialCauseFilters, validateCausePeriod } from '../../../utils/cmo/causeAnalytics.js';
import { watchCauseAnalytics } from '../../../utils/cmo/causeAnalyticsUpdates.js';
import { LineChart } from './MayorTrends.jsx';
import CauseOfDeathPredictiveAnalytics from './CauseOfDeathPredictiveAnalytics.jsx';
import './CauseOfDeathAnalytics.css';

const count = value => value.toLocaleString();
const share = (value, total) => total ? `${(value * 100 / total).toFixed(1)}%` : '0%';

function ChartCard({ title, subtitle, children, footer }) {
  const id = useId();
  return <article className="ca-chart-card" aria-labelledby={id}><header><h3 id={id}>{title}</h3><p>{subtitle}</p></header>{children}<p className="ca-chart-footer">{footer}</p></article>;
}

function CountBars({ rows, total, ranking = false }) {
  const maximum = Math.max(1, ...rows.map(row => row.count));
  return <div className={`ca-count-bars${ranking ? ' is-ranking' : ''}`}>
    {rows.map((row, index) => <div className="ca-count-row" key={row.key}>
      <div className="ca-count-label"><span title={row.label}>{ranking && <small>{index + 1}</small>}{row.label}</span><strong>{count(row.count)} <small>{share(row.count, total)}</small></strong></div>
      <div className="ca-bar-track" aria-hidden="true"><span style={{ width: `${row.count / maximum * 100}%` }} /></div>
    </div>)}
  </div>;
}

export function CauseAnalyticsContent({ data }) {
  const [selectedInterval, setSelectedInterval] = useState(null);
  const interval = selectedInterval || (data.trend.rows.length > 24 ? 'yearly' : 'monthly');
  const summary = data.summary, trend = causeTrendData(data.trend, interval);
  const sexSeries = data.options.sexes.filter(item => data.filters.sex === 'all' || data.filters.sex === item.key);
  const sexMaximum = Math.max(1, ...data.cause_by_sex.flatMap(row => sexSeries.map(item => row.values[item.key])));
  return <>
    <div className="ca-summary">
      <article><span>Records in charts</span><strong>{count(summary.chart_records)}</strong><p>{count(summary.distinct_causes)} confirmed cause label{summary.distinct_causes === 1 ? '' : 's'}</p></article>
      <article><span>Cause label coverage</span><strong>{summary.cohort_records ? `${summary.coverage_percentage}%` : '—'}</strong><p>{count(summary.confirmed)} of {count(summary.cohort_records)} matching records</p></article>
      <article><span>For confirmation</span><strong>{count(summary.for_confirmation)}</strong><p>Suggestions awaiting staff confirmation</p></article>
      <article><span>Not recorded</span><strong>{count(summary.not_recorded)}</strong><p>No confirmed cause or usable suggestion</p></article>
    </div>
    <p className="ca-coverage-note">Coverage counts use the selected dates, age group and sex. The cause filter narrows the charts.</p>
    {summary.chart_records === 0 && <div className="ca-empty-notice" role="status"><strong>No staff-confirmed causes match these filters.</strong><span>Confirm the underlying cause in Applications → Review Documents to include it here, or adjust the filters. OCR suggestions are not counted as confirmed causes.</span></div>}
    <div className="ca-chart-grid">
      <LineChart key={`${interval}:${data.filters.start_date}:${data.filters.end_date}:${trend.series.map(item => item.label).join('|')}`}
        title={`${interval === 'yearly' ? 'Yearly' : 'Monthly'} cause-of-death trend`} subtitle={data.filters.cause ? 'Selected underlying cause · by date of death' : 'Top 3 confirmed causes · by date of death'}
        intervalLabel={interval === 'yearly' ? 'year' : 'month'}
        controls={<div className="ca-trend-controls"><span>Trend interval</span><div role="group" aria-label="Cause-of-death trend interval">{['monthly', 'yearly'].map(value => <button key={value} type="button" aria-pressed={interval === value} onClick={() => setSelectedInterval(value)}>{value === 'monthly' ? 'Monthly' : 'Yearly'}</button>)}</div></div>}
        rows={trend.rows} series={trend.series} empty="No confirmed causes in this period."
        footer={`${data.trend.other_records ? `${count(data.trend.other_records)} record${data.trend.other_records === 1 ? '' : 's'} from other causes ${data.trend.other_records === 1 ? 'is' : 'are'} not drawn in these lines. ` : ''}Periods with no matching records show zero. Dashed segments mark partially selected ${interval === 'yearly' ? 'years' : 'months'}; no future periods or forecasts are shown.`} />
      <ChartCard title="Age at death" subtitle="Confirmed records by age group · use the cause filter to inspect one cause"
        footer={`Age is calculated at the date of death when birth date is available; otherwise the recorded deceased age is used. ${count(summary.missing_age)} records have no valid age.`}>
        <CountBars rows={data.ages} total={summary.chart_records} />
      </ChartCard>
      <ChartCard title="Top causes of death" subtitle="Confirmed underlying causes · up to 10 labels"
        footer={`Percentages use all ${count(summary.chart_records)} confirmed records matching the filters.${data.other_cause_records ? ` Another ${count(data.other_cause_records)} records belong to causes outside the top 10.` : ''}`}>
        {data.top_causes.length ? <CountBars rows={data.top_causes} total={summary.chart_records} ranking /> : <p className="ca-empty-chart">No confirmed causes to rank.</p>}
      </ChartCard>
      <ChartCard title="Cause of death by sex" subtitle="Top 5 confirmed causes · grouped by the deceased’s recorded sex"
        footer={`${count(summary.missing_sex)} records have no recorded sex.${data.other_sex_chart_records ? ` Another ${count(data.other_sex_chart_records)} records belong to causes outside the top 5.` : ''}`}>
        <div className="ca-sex-legend">{sexSeries.map(item => <span key={item.key}><i style={{ background: CAUSE_SEX_COLORS[item.key] }} />{item.label}</span>)}</div>
        {data.cause_by_sex.length ? <div className="ca-sex-groups">{data.cause_by_sex.map(row => <div className="ca-sex-group" key={row.key}>
          <strong title={row.label}>{row.label}<span>{count(row.count)} total</span></strong>
          {sexSeries.map(item => <div className="ca-sex-row" key={item.key}><span>{item.label}</span><div className="ca-bar-track" aria-hidden="true"><span style={{ width: `${row.values[item.key] / sexMaximum * 100}%`, background: CAUSE_SEX_COLORS[item.key] }} /></div><b>{count(row.values[item.key])}</b></div>)}
        </div>)}</div> : <p className="ca-empty-chart">No confirmed causes to compare.</p>}
      </ChartCard>
    </div>
    <details className="ca-monthly-data"><summary>View monthly counts</summary><div className="ca-table-scroll"><table>
      <caption>{causePeriodLabel(data.filters)} · all counts use date of death</caption>
      <thead><tr><th>Month</th><th>All confirmed</th>{data.trend.series.map(item => <th key={item.key}>{item.label}</th>)}</tr></thead>
      <tbody>{data.trend.rows.map(row => <tr key={row.key}><th scope="row">{row.label}{row.partial ? ' *' : ''}</th><td>{count(row.total)}</td>{data.trend.series.map(item => <td key={item.key}>{count(row.values[item.key])}</td>)}</tr>)}</tbody>
    </table></div><p>* Partially selected month. All confirmed includes causes outside the three displayed lines.</p></details>
  </>;
}

export default function CauseOfDeathAnalytics({ active = true }) {
  const id = useId(), draftEdited = useRef(false);
  const [draft, setDraft] = useState(initialCauseFilters);
  const [period, setPeriod] = useState('all');
  const [applied, setApplied] = useState({ period: 'all' }), [reload, setReload] = useState(0);
  const [data, setData] = useState(null), [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [filterError, setFilterError] = useState('');
  const [refreshing, setRefreshing] = useState(false), [updateError, setUpdateError] = useState(''), [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    if (!active) return;
    return watchCauseAnalytics({
      load: signal => fetchCauseOfDeathAnalytics(applied, signal),
      onStart: background => {
        setRefreshing(background);
        if (!background) { setLoading(true); setData(null); setError(''); setUpdateError(''); }
      },
      onData: result => {
        if (!result?.summary || !result?.trend?.rows?.length || !result?.options) throw Error('Unexpected analytics response. Please retry.');
        setData(result); setOptions({ ...result.options, available_years: result.available_years, as_of: result.as_of });
        setError(''); setUpdateError(''); setUpdatedAt(new Date());
        if (!draftEdited.current) setDraft(result.filters);
      },
      onError: (failure, background) => {
        const message = failure.message || 'Unable to load cause-of-death analytics. Please retry.';
        if (background) setUpdateError(message); else setError(message);
      },
      onSettled: () => { setLoading(false); setRefreshing(false); },
    });
  }, [active, applied, reload]);

  const asOf = options?.as_of || initialCauseFilters().end_date;
  const years = [...new Set([...(options?.available_years || [Number(asOf.slice(0, 4))]),
    ...(/^\d{4}$/.test(period) ? [Number(period)] : [])])].sort((a, b) => b - a);
  const causes = [...(options?.causes || [])];
  if (draft.cause && !causes.some(item => item.key === draft.cause)) causes.push({ key: draft.cause, label: draft.cause.toUpperCase() });
  const allYears = period === 'all';
  const requestPeriod = allYears ? 'all' : 'custom';
  const filterKeys = allYears ? ['cause', 'age_group', 'sex'] : ['cause', 'age_group', 'sex', 'start_date', 'end_date'];
  const changed = data && (requestPeriod !== data.filters.period || filterKeys.some(key => draft[key] !== data.filters[key]));
  function change(key, value) { draftEdited.current = true; setDraft(current => ({ ...current, [key]: value })); setFilterError(''); }
  function submit(event) {
    event.preventDefault();
    const message = allYears ? '' : validateCausePeriod(draft, asOf);
    if (message) { setFilterError(message); return; }
    const { cause, age_group, sex } = draft;
    draftEdited.current = false; setFilterError('');
    setApplied(allYears ? { period: 'all', cause, age_group, sex } : { ...draft, period: 'custom' });
  }

  return <section className="cause-analytics" aria-labelledby={`${id}-title`} aria-busy={loading}>
    <header className="ca-section-header"><div><span className="ca-eyebrow">BURIAL ASSISTANCE RECORDS</span><h2 id={`${id}-title`}>Cause of Death Analytics</h2><p>Recorded underlying cause labels, grouped by date of death.</p></div>
      <div className="ca-refresh-status"><span role="status">{refreshing ? 'Updating analytics…' : updatedAt ? `Updated ${new Intl.DateTimeFormat('en', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(updatedAt)} · Auto-updates on` : 'Auto-updates on'}</span>
        <button type="button" className="btn btn-ghost" disabled={loading || refreshing} onClick={() => setReload(value => value + 1)}>Refresh analytics</button></div></header>
    <form className="ca-filter-form" onSubmit={submit}>
      <fieldset disabled={loading}><legend className="mayor-visually-hidden">Filter cause-of-death analytics</legend>
        <label htmlFor={`${id}-period`} className="ca-period-filter">Death year / period<select id={`${id}-period`} value={period} onChange={event => {
          const value = event.target.value; draftEdited.current = true; setPeriod(value); setFilterError('');
          if (value === 'last10') setDraft(current => ({ ...current, ...causeTenYearRange(asOf) }));
          else if (value === 'custom' && allYears) setDraft(current => ({ ...current, ...causeYearRange(asOf.slice(0, 4), asOf) }));
          else if (/^\d{4}$/.test(value)) setDraft(current => ({ ...current, ...causeYearRange(value, asOf) }));
        }}><option value="all">All recorded years</option>{years.map(year => <option key={year} value={year}>{year}{year === Number(asOf.slice(0, 4)) ? ' · year to date' : ''}</option>)}<option value="last10">Last 10 years</option><option value="custom">Custom dates</option></select></label>
        {!allYears && <>
          <label htmlFor={`${id}-from`}>Death date from<input id={`${id}-from`} type="date" required max={asOf} value={draft.start_date} onChange={event => { setPeriod('custom'); change('start_date', event.target.value); }} /></label>
          <label htmlFor={`${id}-to`}>Death date to<input id={`${id}-to`} type="date" required max={asOf} value={draft.end_date} onChange={event => { setPeriod('custom'); change('end_date', event.target.value); }} /></label>
        </>}
        <label htmlFor={`${id}-cause`} className="ca-cause-filter">Underlying cause<select id={`${id}-cause`} value={draft.cause} onChange={event => change('cause', event.target.value)}><option value="">All confirmed causes</option>{causes.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
        <label htmlFor={`${id}-age`}>Age group<select id={`${id}-age`} value={draft.age_group} onChange={event => change('age_group', event.target.value)}><option value="all">All ages</option>{options?.age_groups.map(item => <option key={item.key} value={item.key}>{item.label}{item.key !== 'unknown' ? ' years' : ''}</option>)}</select></label>
        <label htmlFor={`${id}-sex`}>Sex<select id={`${id}-sex`} value={draft.sex} onChange={event => change('sex', event.target.value)}><option value="all">All sexes</option>{options?.sexes.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
        <button type="submit" className="btn btn-primary">Apply filters</button>
      </fieldset>
      {filterError && <p className="ca-error" role="alert">{filterError}</p>}
      {changed && <p className="ca-draft-note" role="status">Filter changes are not applied yet. Select Apply filters to update the charts.</p>}
      {period === 'custom' && <p className="ca-date-note">Choose a custom date range of up to 10 years.</p>}
    </form>
    <div className="ca-scope-note"><strong>Office-wide records · independent of the cemetery selector above.</strong><span>{data ? `${causePeriodLabel(data.filters)}. ` : ''}Counts represent eligible burial-assistance applications, excluding rejected/cancelled applications. These are not citywide mortality rates.</span></div>
    {data?.provenance?.synthetic_demo_records > 0 && <div className="ca-scope-note" role="note"><strong>These charts include {count(data.provenance.synthetic_demo_records)} saved, randomly assigned cause labels.</strong><span>Use these labels to evaluate the software. Medical reporting requires verified certificate transcriptions.</span></div>}
    {updateError && data && <div className="ca-stale-note" role="alert">Latest update failed: {updateError} Showing the last loaded counts. <button type="button" className="btn btn-ghost" disabled={refreshing} onClick={() => setReload(value => value + 1)}>Retry update</button></div>}
    {error ? <div className="ca-load-state ca-error" role="alert"><p>{error}</p><button type="button" className="btn btn-ghost" onClick={() => setReload(value => value + 1)}>Retry analytics</button></div>
      : loading ? <div className="ca-load-state" role="status">Loading cause-of-death analytics…</div> : data && <CauseAnalyticsContent data={data} />}
    <p className="ca-location-note">Location breakdown needs a verified residence for the deceased. Applicant address and place of birth are not used as residence. Cause labels combine capitalization and spacing differences; clinical abbreviations and spelling variants remain separate.</p>
    <CauseOfDeathPredictiveAnalytics active={active} refreshKey={reload} />
  </section>;
}
