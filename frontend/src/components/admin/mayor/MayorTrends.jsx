import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildMayorTrends, formatApprovalHours, MAYOR_SCOPES, mayorMonthlyReport } from '../../../utils/shared/analytics/mayorAnalytics.js';
import './MayorTrends.css';
import { ASSIGNED_STATUS_LABEL } from '../../../utils/shared/inventory/inventoryStatus.js';

const count = value => value.toLocaleString();
const capacityParts = [
  { key: 'available', label: 'Available', color: '#1687c9' },
  { key: 'confirmed', label: 'Confirmed occupied', color: '#e66c45' },
  { key: 'reserved', label: ASSIGNED_STATUS_LABEL, color: '#d99a29' },
  { key: 'unverified', label: 'Needs verification', color: '#9876ba' },
  { key: 'maintenance', label: 'Maintenance', color: '#77869d' },
];
function Legend({ series }) {
  return <div className="mayor-line-legend">{series.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>)}</div>;
}
export function LineChart({ title, subtitle, rows, series, unit = 'records', format = count, empty, footer, loading, error, controls, intervalLabel = 'month' }) {
  const id = useId(), [selected, setSelected] = useState(null);
  const index = Math.min(selected ?? rows.length - 1, rows.length - 1), active = rows[index];
  const height = 230, left = 48, right = 18, top = 18, bottom = 38;
  const wide = rows.length > 12, width = wide ? Math.max(640, left + right + (rows.length - 1) * 48) : 640;
  const scroll = useRef(null);
  useEffect(() => { if (wide && scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth; }, [width, wide]);
  const values = rows.flatMap(row => series.map(item => row[item.key])).filter(value => value != null);
  const maximum = Math.max(1, ...values), step = maximum <= 4 ? 1 : Math.ceil(maximum / 4);
  const max = step * 4, x = index => left + index * (width - left - right) / Math.max(1, rows.length - 1);
  const y = value => height - bottom - value / max * (height - top - bottom);
  const rowLabel = row => `${row.label}${row.partial ? ` — incomplete ${intervalLabel}` : ''}: ${series.map(item => `${item.label} ${format(row[item.key])}`).join(', ')}`;
  return <article className="mayor-stat-card mayor-line-card" aria-labelledby={id}>
    <header><div><h3 id={id}>{title}</h3><p>{subtitle}</p></div><span className="mayor-trend-unit">{unit}</span></header>
    <Legend series={series} />
    {controls}
    {error ? <div className="mayor-chart-state is-error" role="alert">{error}</div> : loading ? <div className="mayor-chart-state" role="status">Loading saved records…</div> : <>
      <div ref={scroll} className="mayor-line-scroll" role="region" aria-label={`${title} chart. Scroll horizontally to inspect longer periods.`} tabIndex={0}>
        <svg viewBox={`0 0 ${width} ${height}`} style={wide ? { width, minWidth: width, height } : undefined} role="group" aria-label={`${title}. Select a ${intervalLabel} to inspect its values.`} className="mayor-line-chart">
          {Array.from({ length: 5 }, (_, tick) => <g key={tick} aria-hidden="true"><line x1={left} x2={width - right} y1={y(tick * step)} y2={y(tick * step)} className="mayor-line-grid" /><text x={left - 9} y={y(tick * step) + 4} textAnchor="end">{tick * step}</text></g>)}
          {rows.at(-1)?.partial && <rect x={x(rows.length - 1) - 17} y={top} width={34} height={height - bottom - top} className="mayor-partial-shade" aria-hidden="true" />}
          {series.map(item => <g key={item.key} aria-hidden="true">
            {rows.slice(1).map((row, i) => row[item.key] != null && rows[i][item.key] != null && <path key={row.key} d={`M${x(i)},${y(rows[i][item.key])} L${x(i + 1)},${y(row[item.key])}`} fill="none" stroke={item.color} strokeWidth="2.5" strokeDasharray={row.partial || rows[i].partial ? '5 5' : undefined} className="mayor-line-path" />)}
            {rows.map((row, i) => row[item.key] != null && <circle key={row.key} cx={x(i)} cy={y(row[item.key])} r={index === i ? 4.5 : 3} fill="var(--bg-card)" stroke={item.color} strokeWidth="2" />)}
          </g>)}
          {rows.map((row, i) => <g key={row.key}>
            <text x={x(i)} y={height - 15} textAnchor="middle" aria-hidden="true">{intervalLabel === 'year' ? row.label : row.label.replace(' ', ' ’').replace('20', '')}{row.partial ? '*' : ''}</text>
            <rect x={x(i) - 16} y={top - 5} width={32} height={height - top + 2} fill="transparent" className="mayor-month-target" tabIndex={0} role="button" aria-label={rowLabel(row)} aria-pressed={index === i} onMouseEnter={() => setSelected(i)} onFocus={() => setSelected(i)} onClick={() => setSelected(i)} onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(i); }
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + (event.key === 'ArrowRight' ? 1 : -1)));
                event.currentTarget.closest('svg').querySelectorAll('.mayor-month-target')[next]?.focus();
              }
            }} />
          </g>)}
        </svg>
      </div>
      <p className={`mayor-chart-scroll-hint${wide ? ' is-long' : ''}`}>Scroll across to see all {intervalLabel}s.</p>
      <div className="mayor-line-readout" aria-live="polite"><strong>{active.label}{active.partial ? ' · Incomplete' : ''}</strong><div>{series.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.label} <b>{format(active[item.key])}</b></span>)}</div></div>
      {values.every(value => value === 0) || !values.length ? <p className="mayor-trend-empty">{empty}</p> : null}
      <p className="mayor-trend-footnote">{footer}</p>
    </>}
  </article>;
}

export default function MayorTrends({ cemetery, applications, burials, capacity, applicationLoading, burialLoading, applicationError, burialError, inventoryLoading, inventoryError, onPrepareReport }) {
  const [scope, setScope] = useState(cemetery), [months, setMonths] = useState(12);
  useEffect(() => { setScope(cemetery); }, [cemetery]);
  const trend = useMemo(() => buildMayorTrends({ applications, burials, scope, months }), [applications, burials, scope, months]);
  const burialSeries = scope === 'all' ? [{ key: 'oldBurials', label: 'Old Cemetery', color: '#1687c9' }, { key: 'newBurials', label: 'New Cemetery', color: '#8b64b0' }]
    : [{ key: 'burials', label: 'Confirmed burials', color: '#1687c9' }];
  const ready = !applicationLoading && !burialLoading && !inventoryLoading && !applicationError && !burialError && !inventoryError;
  const scopeNote = scope === 'all' ? 'Each application is counted once. Unassigned applications are included in the total and listed separately below.'
    : scope === 'unassigned' ? 'Applications without a cemetery assignment. These are excluded from the Old and New Cemetery totals.'
      : 'Applications are grouped by their current cemetery assignment. Unassigned applications are excluded.';
  return <section className="mayor-trends" aria-label="Executive trends and capacity comparison">
    <div className="mayor-trends-heading"><div><span className="mayor-trends-eyebrow">ACTIVITY & SERVICE TRENDS</span><h2>A clearer view of cemetery operations</h2><p>Monthly activity from saved records · Asia/Manila</p></div>
      <div className="mayor-trends-controls"><label>Trend scope<select aria-label="Trend scope" value={scope} onChange={event => setScope(event.target.value)}>{Object.entries(MAYOR_SCOPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Period<select aria-label="Trend period" value={months} onChange={event => setMonths(Number(event.target.value))}><option value={6}>Last 6 months</option><option value={12}>Last 12 months</option></select></label></div>
    </div>
    <p className="mayor-trends-scope">{scopeNote} The latest month is incomplete and uses a dashed line. A gap in approval time means no valid timed approval.</p>
    <div className="mayor-trends-grid">
      <LineChart key={`burial:${scope}:${months}`} title="Monthly Burial Trend" subtitle="Confirmed interments by actual burial date" rows={trend.rows} series={burialSeries} loading={burialLoading} error={burialError} empty="No dated confirmed burials in this period." footer={`${trend.undatedBurials} confirmed record${trend.undatedBurials === 1 ? '' : 's'} without a valid burial date excluded. Approvals and slot assignments are not burials.`} />
      <LineChart key={`applications:${scope}:${months}`} title="Applications Received vs Approved" subtitle="Each event uses its own submission or approval date" rows={trend.rows} series={[{ key: 'received', label: 'Received', color: '#1687c9' }, { key: 'approved', label: 'Approved', color: '#239c77' }]} loading={applicationLoading} error={applicationError} empty="No application activity in this period." footer="Approvals can belong to applications submitted in earlier months; these lines are not a conversion rate." />
      <LineChart key={`timing:${scope}:${months}`} title="Approval Time Trend" subtitle="Average submission-to-approval duration, by approval month" rows={trend.rows} unit="hours" series={[{ key: 'approvalHours', label: 'Average approval time', color: '#8b64b0' }]} format={formatApprovalHours} loading={applicationLoading} error={applicationError} empty="No valid approval timing in this period." footer={`${trend.totals.timingCount} valid timed approval${trend.totals.timingCount === 1 ? '' : 's'} · ${trend.totals.missingTiming} missing or invalid timing excluded. Zero means a recorded duration of zero.`} />
      <article className="mayor-stat-card mayor-line-card mayor-capacity-comparison" aria-label="Cemetery Capacity Comparison">
        <header><div><h3>Cemetery Capacity Comparison</h3><p>Current inventory · both cemeteries · not date-filtered</p></div><span className="mayor-trend-unit">snapshot</span></header>
        <Legend series={capacityParts} />
        {inventoryError ? <div className="mayor-chart-state is-error" role="alert">{inventoryError}</div> : inventoryLoading ? <div className="mayor-chart-state" role="status">Loading current inventory…</div> : <>
          <div className="mayor-compare-bars">{capacity.map(row => <div key={row.cemetery} className="mayor-compare-row"><div><strong>{MAYOR_SCOPES[row.cemetery]}</strong><span>{count(row.total)} records</span></div><div className="mayor-compare-track" role="img" aria-label={`${MAYOR_SCOPES[row.cemetery]}: ${capacityParts.map(part => `${part.label} ${row[part.key]}`).join(', ')}`}>{capacityParts.map(part => row[part.key] > 0 && <span key={part.key} style={{ width: `${row[part.key] / row.total * 100}%`, background: part.color }} title={`${part.label}: ${count(row[part.key])}`} />)}</div><p>{count(row.available)} available · {row.total ? Math.round((row.total - row.available) / row.total * 100) : 0}% unavailable</p></div>)}</div>
          <div className="mayor-capacity-table-wrap"><table className="mayor-capacity-table"><caption className="mayor-visually-hidden">Current capacity counts by cemetery</caption><thead><tr><th>Status</th><th>Old</th><th>New</th></tr></thead><tbody>{capacityParts.map(part => <tr key={part.key}><th scope="row"><i style={{ background: part.color }} />{part.label}</th>{['old', 'new'].map(code => <td key={code}>{count(capacity.find(row => row.cemetery === code)?.[part.key] || 0)}</td>)}</tr>)}</tbody></table></div>
          <p className="mayor-trend-footnote">Recorded ground plots and individual niches. Bar lengths show proportions within each cemetery; totals appear above.</p>
        </>}
      </article>
    </div>
    {!applicationLoading && !burialLoading && !applicationError && !burialError && <details className="mayor-trend-data"><summary>View monthly data · {MAYOR_SCOPES[scope]}</summary><div className="mayor-month-table-wrap"><table><caption>Monthly activity · {MAYOR_SCOPES[scope]} · {trend.rows[0].label} – {trend.rows.at(-1).label}</caption><thead><tr><th>Month</th><th>Burials</th><th>Received</th><th>Approved</th><th>Unassigned received</th><th>Approval time</th><th>Timed approvals</th></tr></thead><tbody>{trend.rows.map(row => <tr key={row.key}><th scope="row">{row.label}{row.partial ? ' *' : ''}</th><td>{row.burials}</td><td>{row.received}</td><td>{row.approved}</td><td>{row.unassignedReceived}</td><td>{formatApprovalHours(row.approvalHours)}</td><td>{row.timingCount}</td></tr>)}</tbody></table></div><p>* Month to date; incomplete.</p></details>}
    <div className="mayor-trend-report"><span>Prepare a monthly report using the same confirmed dates and counting rules.</span><button type="button" className="btn btn-ghost" disabled={!ready} onClick={() => onPrepareReport(mayorMonthlyReport({ applications, burials, capacity, scope }))}>Prepare monthly report</button></div>
  </section>;
}
