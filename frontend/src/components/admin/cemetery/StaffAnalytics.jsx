import { useId, useMemo, useState } from 'react';
import { staffAvailableSections, staffBurialActivity, staffFloorCapacity, STAFF_SEX_FILTERS, STAFF_ANALYTICS_MONTHS, staffAgeAnalyticsYears, staffDeceasedAgeDistribution } from '../../../utils/cemetery-staff/staffAnalytics.js';
import { SLOT_STATUSES } from '../../../utils/cemetery-staff/staffDashboard.js';
import { inventoryStatusLabel } from '../../../utils/shared/inventory/inventoryStatus.js';
import './StaffAnalytics.css';

const COLORS = { available: '#1687c9', occupied: '#07577f', reserved: '#d49a29', maintenance: '#de6d65', other: '#94a3b8' };
const AGE_SERIES_STYLES = {
  M: { color: '#1687c9', dash: undefined },
  F: { color: '#ce4080', dash: '8 4' },
  O: { color: '#8660c8', dash: '3 4' },
  unknown: { color: '#69798d', dash: '2 6' },
};
const label = status => status === 'other' ? 'Other status' : inventoryStatusLabel(status, true);
const number = value => value.toLocaleString();
const cemeteryName = code => code === 'new' ? 'New Cemetery' : 'Old Cemetery';

function State({ loading, error, onRetry, children }) {
  return <div className={`sa-state${error ? ' sa-error' : ''}`} role={error ? 'alert' : 'status'}>
    {loading && !error && <span className="sa-loading-mark" aria-hidden="true" />}
    <p>{error || children}</p>{error && onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>Retry loading</button>}
  </div>;
}

function DeceasedAgeAnalytics({ cemetery, records, loading, error, onRetry, onBurials }) {
  const id = useId();
  const [filters, setFilters] = useState(() => {
    const { today } = staffDeceasedAgeDistribution([], cemetery);
    const month = Number(today.slice(5, 7));
    return { period: 'yearly', sex: 'all', year: Number(today.slice(0, 4)), month, quarter: Math.ceil(month / 3) };
  });
  const [selection, setSelection] = useState(null);
  const changeFilter = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setSelection(null); };
  const data = useMemo(() => staffDeceasedAgeDistribution(records, cemetery, filters), [records, cemetery, filters]);
  const years = useMemo(() => [...new Set([...staffAgeAnalyticsYears(records, cemetery), Number(filters.year)])].sort((a, b) => b - a), [records, cemetery, filters.year]);
  const selected = data.rows.find(row => row.key === selection) || data.rows.reduce((largest, row) => row.count > largest.count ? row : largest);
  const series = data.series.filter(line => filters.sex !== 'all' || ['M', 'F'].includes(line.key) || line.total > 0);
  const step = Math.ceil(Math.max(4, ...series.flatMap(line => data.rows.map(row => row.bySex[line.key]))) / 4), ceiling = step * 4;
  const left = 52, right = 22, top = 30, bottom = 190, width = 720;
  const x = index => left + index * (width - left - right) / (data.rows.length - 1);
  const y = count => bottom - count / ceiling * (bottom - top);
  return <section className="sd-card sa-ages" aria-labelledby={`${id}-age-title`}>
    <header className="sd-card-head"><div><span className="sd-eyebrow">DECEASED AGE ANALYTICS</span><h2 id={`${id}-age-title`}>Deceased by age group and sex</h2><p className="sa-subtitle">{cemeteryName(cemetery)} &middot; Age at death of confirmed burials</p></div>
      <div className="sa-period" role="group" aria-label="Deceased age period">{[['yearly', 'Yearly'], ['quarterly', 'Quarterly'], ['monthly', 'Monthly']].map(([value, title]) => <button type="button" key={value} aria-pressed={filters.period === value} onClick={() => changeFilter('period', value)}>{title}</button>)}</div>
    </header>
    <div className="sa-age-filters" role="group" aria-label="Deceased age filters">
      <label htmlFor={`${id}-age-sex`}>Sex<select id={`${id}-age-sex`} value={filters.sex} onChange={event => changeFilter('sex', event.target.value)}>{Object.entries(STAFF_SEX_FILTERS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>
      <label htmlFor={`${id}-age-year`}>Year<select id={`${id}-age-year`} value={filters.year} onChange={event => changeFilter('year', Number(event.target.value))}>{years.map(year => <option key={year} value={year}>{year}</option>)}</select></label>
      {filters.period === 'quarterly' && <label htmlFor={`${id}-age-quarter`}>Quarter<select id={`${id}-age-quarter`} value={filters.quarter} onChange={event => changeFilter('quarter', Number(event.target.value))}>{[1, 2, 3, 4].map(quarter => <option key={quarter} value={quarter}>Q{quarter} ({STAFF_ANALYTICS_MONTHS[(quarter - 1) * 3].slice(0, 3)}&ndash;{STAFF_ANALYTICS_MONTHS[quarter * 3 - 1].slice(0, 3)})</option>)}</select></label>}
      {filters.period === 'monthly' && <label htmlFor={`${id}-age-month`}>Month<select id={`${id}-age-month`} value={filters.month} onChange={event => changeFilter('month', Number(event.target.value))}>{STAFF_ANALYTICS_MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>}
    </div>
    {loading || error ? <State loading={loading} error={error} onRetry={onRetry}>Loading deceased age analytics&hellip;</State> : <>
      <div className="sa-activity-summary sa-age-summary" aria-live="polite"><div><strong>{number(data.total)}</strong><span>deceased with a known age</span></div><p><strong>{data.periodLabel}{data.partial ? ' · To date' : ''}</strong><span>{STAFF_SEX_FILTERS[filters.sex]} &middot; {number(data.matched)} confirmed burial{data.matched === 1 ? '' : 's'}</span></p></div>
      {data.total === 0 ? <State>{data.matched > 0 ? 'No valid ages recorded for the burials matching these filters.' : 'No confirmed burials match these filters.'}</State> : <>
        <ul className="sa-age-legend" aria-label="Deceased age chart legend">{series.map(line => <li key={line.key}>
          <svg viewBox="0 0 30 12" aria-hidden="true"><line x1="1" x2="29" y1="6" y2="6" stroke={AGE_SERIES_STYLES[line.key].color} strokeDasharray={AGE_SERIES_STYLES[line.key].dash} strokeWidth="2.5"/></svg>
          <span>{line.label}</span><strong>{number(line.total)}</strong>
        </li>)}</ul>
        <div className="sa-trend-scroll" role="region" aria-label="Scrollable deceased age line chart" tabIndex={0}>
          <svg className="sa-trend-chart sa-age-chart" viewBox="0 0 720 250" role="img" aria-labelledby={`${id}-age-chart-title`} aria-describedby={`${id}-age-note`}>
            <title id={`${id}-age-chart-title`}>{`${cemeteryName(cemetery)} deceased by age group and sex, ${data.periodLabel}: ${data.rows.map(row => `${row.label} years: ${series.map(line => `${line.label} ${row.bySex[line.key]}`).join(', ')}`).join('; ')}`}</title>
            <g aria-hidden="true">
              <text className="sa-axis-label" x={left} y="14">Number of deceased</text>
              {[0, 1, 2, 3, 4].map(index => <g key={index}><line className="sa-gridline" x1={left} x2={width - right} y1={y(step * index)} y2={y(step * index)}/><text className="sa-axis-label" x={left - 10} y={y(step * index) + 4} textAnchor="end">{number(step * index)}</text></g>)}
              {series.map(line => <g className="sa-age-series" data-sex={line.key} key={line.key}>
                <polyline points={data.rows.map((row, index) => `${x(index)},${y(row.bySex[line.key])}`).join(' ')} className="sa-trend-line" style={{ stroke: AGE_SERIES_STYLES[line.key].color, strokeDasharray: AGE_SERIES_STYLES[line.key].dash }}/>
                {data.rows.map((row, index) => <circle key={row.key} cx={x(index)} cy={y(row.bySex[line.key])} r={selected.key === row.key ? 5 : 3.5} className="sa-trend-dot" style={{ fill: AGE_SERIES_STYLES[line.key].color }}/>) }
              </g>)}
              {data.rows.map((row, index) => <text key={row.key} className="sa-axis-label" x={x(index)} y="212" textAnchor="middle">{row.label}</text>)}
              <text className="sa-axis-label" x={(left + width - right) / 2} y="240" textAnchor="middle">Age at death (years)</text>
            </g>
          </svg>
        </div>
        <p className="sa-age-detail" aria-live="polite"><strong>{selected.label} years</strong><span>{number(selected.count)} deceased &middot; {(selected.count / data.total * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}% of known ages</span></p>
        <dl className="sa-age-breakdown" aria-label={`Sex breakdown for ages ${selected.label}`}>{series.map(line => <div key={line.key}><dt><i style={{ background: AGE_SERIES_STYLES[line.key].color }} aria-hidden="true"/>{line.label}</dt><dd>{number(selected.bySex[line.key])}</dd></div>)}</dl>
        <div className="sa-month-picker sa-age-picker" role="group" aria-label="Inspect an age group">{data.rows.map(row => <button type="button" key={row.key} aria-pressed={selected.key === row.key} onClick={() => setSelection(row.key)}><span>{row.label} years</span><strong>{number(row.count)}</strong></button>)}</div>
      </>}
      <p className="sd-note" id={`${id}-age-note`}>Each line shows a sex; the age-group buttons show the combined count for the selected filters. Filters use the actual burial date. Ages are calculated from birth and death dates, including complete dates in historical records, with recorded age used when dates are unavailable. Unknown ages are excluded from the chart.{data.partial && ' The selected period is incomplete.'}{data.missingAge > 0 && ` ${number(data.missingAge)} matching burial${data.missingAge === 1 ? ' has' : 's have'} no valid age.`}{data.undated > 0 && ` ${number(data.undated)} confirmed record${data.undated === 1 ? '' : 's'} for this cemetery and sex cannot be filtered by period because the burial date is missing or invalid.`}</p>
      {onBurials && data.series.some(line => line.key === 'unknown' && line.total > 0) && <button type="button" className="sd-text-action" onClick={onBurials}>Complete missing sex details in burial records <span aria-hidden="true">&rarr;</span></button>}
    </>}
  </section>;
}

function BurialActivity({ cemetery, records, loading, error, onRetry, onBurials }) {
  const [months, setMonths] = useState(6), [selection, setSelection] = useState(null);
  const id = useId();
  const data = useMemo(() => staffBurialActivity(records, cemetery, months), [records, cemetery, months]);
  const index = data.rows.findIndex(row => row.key === selection);
  const selected = data.rows[index < 0 ? data.rows.length - 1 : index];
  const maximum = Math.max(4, ...data.rows.map(row => row.burials)), step = Math.ceil(maximum / 4), ceiling = step * 4;
  const left = 36, right = 18, top = 20, bottom = 185, width = 720;
  const x = index => left + index * (width - left - right) / Math.max(1, data.rows.length - 1);
  const y = value => bottom - value / ceiling * (bottom - top);
  const points = data.rows.map((row, i) => `${x(i)},${y(row.burials)}`).join(' ');
  return <section className="sd-card sa-activity" aria-labelledby={`${id}-title`}>
    <header className="sd-card-head"><div><span className="sd-eyebrow">BURIAL ACTIVITY</span><h2 id={`${id}-title`}>Confirmed burials over time</h2><p className="sa-subtitle">{cemeteryName(cemetery)} · Verified actual burial dates</p></div>
      <div className="sa-period" role="group" aria-label="Burial activity period">{[6, 12].map(value => <button type="button" key={value} aria-pressed={months === value} onClick={() => { setMonths(value); setSelection(null); }}>Last {value} months</button>)}</div>
    </header>
    {loading || error ? <State loading={loading} error={error} onRetry={onRetry}>Loading confirmed burial activity…</State> : <>
      <div className="sa-activity-summary"><div><strong>{number(data.total)}</strong><span>confirmed burials in this period</span></div><p aria-live="polite"><strong>{selected.label}</strong><span>{number(selected.burials)} confirmed{selected.partial ? ' · Month to date' : ''}</span></p></div>
      <div className="sa-trend-scroll" role="region" aria-label="Scrollable monthly burial chart" tabIndex={0}>
        <svg className="sa-trend-chart" viewBox="0 0 720 225" role="img" aria-label={`${cemeteryName(cemetery)} monthly confirmed burials: ${data.rows.map(row => `${row.label}: ${row.burials}${row.partial ? ', month to date' : ''}`).join('; ')}`}>
          <defs><linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#1687c9" stopOpacity=".18"/><stop offset="100%" stopColor="#1687c9" stopOpacity=".01"/></linearGradient></defs>
          {[0, 1, 2, 3, 4].map(i => <g key={i} aria-hidden="true"><line className="sa-gridline" x1={left} x2={width - right} y1={y(step * i)} y2={y(step * i)}/><text className="sa-axis-label" x={left - 9} y={y(step * i) + 4} textAnchor="end">{step * i}</text></g>)}
          <polygon points={`${left},${bottom} ${points} ${width - right},${bottom}`} fill={`url(#${id}-fill)`}/>
          <polyline points={points} className="sa-trend-line"/>
          {data.rows.map((row, i) => <g key={row.key} aria-hidden="true"><circle cx={x(i)} cy={y(row.burials)} r={row.key === selected.key ? 5 : 3.5} className="sa-trend-dot"/><text className="sa-axis-label" x={x(i)} y="208" textAnchor={i === 0 ? 'start' : i === data.rows.length - 1 ? 'end' : 'middle'}>{row.label.split(' ')[0]}{row.partial ? '*' : ''}</text></g>)}
        </svg>
      </div>
      <div className="sa-month-picker" role="group" aria-label="Inspect a burial activity month">{data.rows.map(row => <button type="button" key={row.key} aria-pressed={selected.key === row.key} onClick={() => setSelection(row.key)}><span>{row.label}{row.partial ? '*' : ''}</span><strong>{row.burials}</strong></button>)}</div>
      <p className="sd-note">* Current month is incomplete. Assignments and scheduled dates are excluded.{data.undated > 0 && ` ${number(data.undated)} confirmed record${data.undated === 1 ? '' : 's'} without a valid actual burial date are excluded.`}{data.total === 0 && ' No dated confirmed burials in this period.'}</p>
    </>}
    <button type="button" className="sd-text-action" onClick={onBurials}>Open burial records <span aria-hidden="true">→</span></button>
  </section>;
}

function FloorCapacity({ slots, cemetery, ready, error }) {
  const [selection, setSelection] = useState(null), id = useId();
  const floors = useMemo(() => staffFloorCapacity(slots, cemetery), [slots, cemetery]);
  const selected = floors.find(row => row.label === selection) || floors[0];
  const maximum = Math.max(1, ...floors.map(row => row.total));
  return <section className="sd-card sa-floors" aria-labelledby={`${id}-title`}>
    <header className="sd-card-head"><div><span className="sd-eyebrow">FLOOR CAPACITY</span><h2 id={`${id}-title`}>Niches by floor</h2><p className="sa-subtitle">Current inventory · Includes recorded A/B slots</p></div></header>
    {!ready || error ? <State loading={!ready} error={error}>Loading niche inventory…</State> : !floors.length ? <State>No niche floors recorded for this cemetery.</State> : <>
      <div className="sa-floor-chart" role="group" aria-label="Inspect capacity by floor">{floors.map(row => <button type="button" className="sa-floor-column" key={row.label} aria-pressed={selected.label === row.label} onClick={() => setSelection(row.label)} aria-label={`${row.label}: ${row.total} niches, ${row.available} available, ${row.occupied} occupied, ${row.reserved} awaiting burial, ${row.maintenance} maintenance`}>
        <strong>{number(row.total)}</strong><span className="sa-floor-track" aria-hidden="true"><span className="sa-floor-stack" style={{ height: `${row.total / maximum * 100}%` }}>{SLOT_STATUSES.map(status => row[status] > 0 && <span key={status} style={{ height: `${row[status] / row.total * 100}%`, background: COLORS[status] }}/>)}</span></span><span>{row.label}</span>
      </button>)}</div>
      <div className="sa-floor-detail" aria-live="polite"><strong>{selected.label}</strong><dl>{SLOT_STATUSES.filter(status => status !== 'other' || selected.other > 0).map(status => <div key={status}><dt><i style={{ background: COLORS[status] }}/>{label(status)}</dt><dd>{number(selected[status])}</dd></div>)}</dl></div>
      <p className="sd-note">Counts cover individual niches, including recorded extra floors. Occupied shows inventory status; confirmed burials are counted separately above.</p>
    </>}
  </section>;
}

function AvailableSections({ slots, cemetery, ready, error, onSection }) {
  const id = useId(), rows = useMemo(() => staffAvailableSections(slots, cemetery), [slots, cemetery]);
  const maximum = Math.max(1, ...rows.map(row => row.available));
  return <section className="sd-card sa-available" aria-labelledby={`${id}-title`}>
    <header className="sd-card-head"><div><span className="sd-eyebrow">SPACE AT A GLANCE</span><h2 id={`${id}-title`}>Most available niches</h2><p className="sa-subtitle">Top 5 sections · Current available slots</p></div></header>
    {!ready || error ? <State loading={!ready} error={error}>Loading section capacity…</State> : !rows.length ? <State>No available niches recorded for this cemetery.</State> : <>
      <div className="sa-available-chart">{rows.map((row, index) => <button type="button" key={row.name} onClick={() => onSection(row.name, cemetery)} aria-label={`${row.name}: ${row.available} available of ${row.total} niches. Open section.`}>
        <span className="sa-rank">{String(index + 1).padStart(2, '0')}</span><span className="sa-available-row"><span><strong>{row.name}</strong><b>{number(row.available)}</b></span><span className="sa-available-track" aria-hidden="true"><span style={{ width: `${row.available / maximum * 100}%` }}/></span><small>{number(row.total)} total niches <span aria-hidden="true">↗</span></small></span>
      </button>)}</div>
      <p className="sd-note">Bars compare available counts across sections. Assigned niches awaiting burial are excluded. Select a section to open its niche layout.</p>
    </>}
  </section>;
}

export default function StaffAnalytics({ slots, cemetery, inventoryReady, inventoryError, burials, burialsLoading, burialsError, onRetryBurials, onBurials, onSection }) {
  return <div className="staff-analytics" aria-label="Cemetery staff analytics">
    <DeceasedAgeAnalytics cemetery={cemetery} records={burials} loading={burialsLoading} error={burialsError} onRetry={onRetryBurials} onBurials={onBurials}/>
    <BurialActivity cemetery={cemetery} records={burials} loading={burialsLoading} error={burialsError} onRetry={onRetryBurials} onBurials={onBurials}/>
    <div className="sa-inventory-grid" key={cemetery}><FloorCapacity slots={slots} cemetery={cemetery} ready={inventoryReady} error={inventoryError}/><AvailableSections slots={slots} cemetery={cemetery} ready={inventoryReady} error={inventoryError} onSection={onSection}/></div>
  </div>;
}
