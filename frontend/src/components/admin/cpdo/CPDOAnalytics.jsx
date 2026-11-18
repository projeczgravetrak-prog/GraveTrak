import { summarizeCPDOInventory as summarize } from '../../../utils/cpdo/cpdoAnalytics.js';
import CountUpNumber from './CountUpNumber.jsx';
import { memo, useMemo, useState } from 'react';
import './CPDOAnalytics.css';
import { activeInventoryForZones, buildStackInventory, compareInventorySections } from '../../../utils/shared/inventory/cpdoInventory.js';
import { planningSectionStatusCounts } from '../../../utils/shared/maps/planningSections.js';

const COLORS = { occupied: '#ed8956', available: '#1687c9', maintenance: '#8491aa', partial: '#e9af58', other: '#aa85bf' };
const NAME = { old: 'Old Cemetery', new: 'New Cemetery' };

function Legend({ showPartial = true }) {
  return <div className="cpdo-legend">{Object.entries(COLORS).filter(([name]) => showPartial || name !== 'partial').map(([name, color]) => <span key={name}><i style={{ background: color }} />{name === 'partial' ? 'partly occupied' : name}</span>)}</div>;
}

function Donut({ counts, label, ready, resetKey, isStack = false }) {
  const shownOccupied = isStack ? counts.withOccupants : counts.occupied;
  const shownRate = isStack ? counts.withOccupantsRate : counts.rate;
  const caption = isStack ? 'with occupants' : 'occupied';
  const occupied = counts.total ? counts.occupied / counts.total * 100 : 0;
  const available = counts.total ? occupied + counts.available / counts.total * 100 : 0;
  const maintenance = counts.total ? available + counts.maintenance / counts.total * 100 : 0;
  const partial = counts.total ? maintenance + counts.partial / counts.total * 100 : 0;
  const fill = counts.total ? `conic-gradient(${COLORS.occupied} 0 ${occupied}%, ${COLORS.available} ${occupied}% ${available}%, ${COLORS.maintenance} ${available}% ${maintenance}%, ${COLORS.partial} ${maintenance}% ${partial}%, ${COLORS.other} ${partial}% 100%)` : 'var(--border)';
  return <div className="cpdo-donut" style={{ '--fill': fill }} role="img" aria-label={counts.total ? `${label}: ${shownOccupied} of ${counts.total} ${caption}` : `${label}: no registered units`}><div><strong>{counts.total ? <CountUpNumber value={shownRate} ready={ready} resetKey={resetKey} suffix="%" decimals={1} /> : '—'}</strong><small>{counts.total ? caption : 'no records'}</small></div></div>;
}

function InventoryBreakdown({ counts, isStack }) {
  const categories = [
    ['occupied', isStack ? 'Fully occupied' : 'Occupied'],
    ...(isStack ? [['partial', 'Partly occupied']] : []),
    ['available', isStack ? 'Fully available' : 'Available'],
    ...(['maintenance', 'other'].filter(status => counts[status] > 0).map(status => [status, status === 'maintenance' ? 'Under maintenance' : 'Other / awaiting burial'])),
  ];
  return <dl className="cpdo-inventory-breakdown" aria-label={isStack ? 'Stack status breakdown' : 'Niche status breakdown'}>
    {categories.map(([status, label]) => <div key={status}><dt><i style={{ background: COLORS[status] }} aria-hidden="true" />{label}</dt><dd>{counts[status].toLocaleString()}</dd></div>)}
  </dl>;
}

function CPDOAnalytics({ inventoryRows, sectionsByCemetery, ready = true }) {
  const [activeCemetery, setActiveCemetery] = useState('old');
  const data = useMemo(() => {
    const inventory = inventoryRows.filter(row => row.kind === 'niche');
    const nicheRows = ['old', 'new'].flatMap(code => activeInventoryForZones(inventory, sectionsByCemetery[code], code));
    const stackRows = buildStackInventory(nicheRows);
    const cemetery = ['old', 'new'].map(code => ({ code,
      ground: summarize(stackRows.filter(row => row.cemeteryCode === code)),
      niches: summarize(nicheRows.filter(row => row.cemeteryCode === code)) }));
    const group = (rows, getCode, getName) => {
      const map = new Map();
      rows.forEach(row => { const code = getCode(row) || 'old'; const name = getName(row) || 'Unassigned'; const key = `${code}:${name}`; if (!map.has(key)) map.set(key, { key, code, name, rows: [] }); map.get(key).rows.push(row); });
      return [...map.values()].map(row => ({ ...row, counts: summarize(row.rows) })).sort((a, b) => b.counts.total - a.counts.total || a.name.localeCompare(b.name));
    };
    const ground = group(stackRows, row => row.cemeteryCode, row => row.sectionName);
    const niches = group(nicheRows, row => row.cemeteryCode, row => row.sectionName);
    const zonesByCemetery = {
      old: planningSectionStatusCounts(sectionsByCemetery.old),
      new: planningSectionStatusCounts(sectionsByCemetery.new),
    };
    return { cemetery, ground, niches, zonesByCemetery };
  }, [inventoryRows, sectionsByCemetery]);
  const selectedCemetery = data.cemetery.find(row => row.code === activeCemetery) || data.cemetery[0];
  const ground = selectedCemetery.ground;
  const niches = selectedCemetery.niches;
  const activeZones = data.zonesByCemetery[activeCemetery];
  const zoneTotal = Object.values(activeZones).reduce((sum, count) => sum + count, 0);
  const activeGround = data.ground.filter(row => row.code === activeCemetery)
    .sort((a, b) => compareInventorySections(a.name, b.name));
  const activeNiches = data.niches.filter(row => row.code === activeCemetery);
  const orderedNiches = [...activeNiches].sort((a, b) => compareInventorySections(a.name, b.name));
  const largestNiche = Math.max(1, ...activeNiches.map(row => row.counts.total));
  const ranked = activeNiches.filter(row => row.counts.total >= 5).sort((a, b) => b.counts.rate - a.counts.rate || b.counts.occupied - a.counts.occupied).slice(0, 6);
  const zoneColors = { active: '#1687c9', planned: '#e9af58', maintenance: '#8491aa', unknown: '#aa85bf' };
  let progress = 0;
  const zoneGradient = Object.entries(activeZones).map(([name, count]) => { const start = progress; progress += zoneTotal ? count / zoneTotal * 100 : 0; return `${zoneColors[name]} ${start}% ${progress}%`; }).join(', ');

  return <div className={`cpdo-analytics${ready ? ' is-ready' : ''}`}>
    <div className="cpdo-intro"><div><span className="cpdo-eyebrow">CAPACITY OVERVIEW</span><h2>{NAME[activeCemetery]} analytics</h2><p>Stack positions and their individual niches across active sections of the selected cemetery.</p></div><div className="cpdo-intro-actions"><div className="cpdo-cemetery-switcher" role="tablist" aria-label="Select cemetery analytics">{['old', 'new'].map(code => <button key={code} type="button" role="tab" aria-selected={activeCemetery === code} className={activeCemetery === code ? 'active' : ''} onClick={() => setActiveCemetery(code)}>{NAME[code]}</button>)}</div><span className="cpdo-live">{NAME[activeCemetery]}</span></div></div>
    <div className="cpdo-kpis">
      <div><span>Stack positions</span><strong><CountUpNumber value={ground.total} ready={ready} resetKey={activeCemetery} /></strong><small>Vertical columns of niches</small></div>
      <div><span>Apartment niches</span><strong><CountUpNumber value={niches.total} ready={ready} resetKey={activeCemetery} /></strong><small>{niches.available.toLocaleString()} available</small></div>
      <div><span>Sections</span><strong><CountUpNumber value={zoneTotal} ready={ready} resetKey={activeCemetery} /></strong><small>{activeZones.active} active · {activeZones.planned} planned · {activeZones.maintenance} maintenance{activeZones.unknown > 0 ? ` · ${activeZones.unknown} unknown` : ''}</small></div>
      <div className="cpdo-kpi-highlight"><span>Niche occupancy</span><strong><CountUpNumber value={niches.rate} ready={ready} resetKey={activeCemetery} suffix="%" decimals={1} /></strong><small>{niches.occupied} of {niches.total} niches occupied</small></div>
    </div>
    <div className="cpdo-grid" key={activeCemetery}>
      <section className="planning-card cpdo-panel cpdo-compare"><header><span className="cpdo-eyebrow">{NAME[activeCemetery].toUpperCase()}</span><h3>{NAME[activeCemetery]} inventory</h3><p>Occupied share of the selected cemetery's registered inventory.</p></header><div className="cpdo-cemeteries"><div className="cpdo-cemetery"><h4>{NAME[activeCemetery]}</h4><p className="cpdo-map-count">{zoneTotal} sections in this cemetery</p><div className="cpdo-donut-pair">{[['Stack positions', ground], ['Apartment niches', niches]].map(([label, counts]) => <div key={label}><Donut counts={counts} isStack={label === 'Stack positions'} ready={ready} resetKey={activeCemetery} label={`${NAME[activeCemetery]} ${label}`} /><b>{label}</b><span>{counts.total ? `${(label === 'Stack positions' ? counts.withOccupants : counts.occupied).toLocaleString()} / ${counts.total.toLocaleString()} ${label === 'Stack positions' ? 'with occupants' : 'occupied'}` : 'No registered units'}</span>{counts.total ? <InventoryBreakdown counts={counts} isStack={label === 'Stack positions'} /> : <small>{activeCemetery === 'new' && label === 'Stack positions' ? 'Map layout only' : 'No inventory yet'}</small>}</div>)}</div></div></div><Legend /></section>
      <section className="planning-card cpdo-panel cpdo-zone-panel"><header><span className="cpdo-eyebrow">ZONING</span><h3>{NAME[activeCemetery]} section status</h3><p>All current sections, including existing map sections. Archived and deleted sections are excluded.</p></header>{zoneTotal ? <><div className="cpdo-zone-donut" role="img" aria-label={NAME[activeCemetery] + ': ' + zoneTotal + ' sections. ' + Object.entries(activeZones).map(([name, count]) => count + ' ' + name).join(', ')} style={{ '--fill': `conic-gradient(${zoneGradient})` }}><div><strong><CountUpNumber value={zoneTotal} ready={ready} resetKey={activeCemetery} /></strong><small>sections</small></div></div><div className="cpdo-zone-key">{Object.entries(activeZones).filter(([name, count]) => name !== 'unknown' || count > 0).map(([name, count]) => <div key={name}><i style={{ background: zoneColors[name] }} /><span>{name}</span><b>{count}</b></div>)}</div></> : <p className="cpdo-empty">No current sections.</p>}</section>
      <section className="planning-card cpdo-panel cpdo-ground-panel"><header><span className="cpdo-eyebrow">STACK POSITIONS</span><h3>{NAME[activeCemetery]} stacks by section</h3><p>Each bar shows the status breakdown within its section; the number shows total stack positions. Available means all niches are available; occupied means all are occupied.</p></header>{activeGround.length ? <div className="cpdo-ground-chart">{activeGround.map((row, index) => <div className="cpdo-ground-row" key={row.key} style={{ '--cpdo-delay': Math.min(index, 9) * 45 + 'ms' }}><div className="cpdo-row-name"><b>{row.name}</b><small>{NAME[activeCemetery]}</small></div><div className="cpdo-ground-area"><div className="cpdo-ground-bar" style={{ width: '100%' }} role="img" aria-label={`${row.name}: ${row.counts.occupied} occupied, ${row.counts.available} available, ${row.counts.maintenance} maintenance`}>{Object.entries(COLORS).map(([status, color]) => row.counts[status] > 0 && <span key={status} title={`${row.counts[status]} ${status}`} style={{ width: `${row.counts[status] / row.counts.total * 100}%`, background: color }} />)}</div></div><b className="cpdo-row-count">{row.counts.total}</b></div>)}</div> : <p className="cpdo-empty">No stack positions recorded yet.</p>}<Legend /></section>
      <section className="planning-card cpdo-panel cpdo-niche-panel"><header><span className="cpdo-eyebrow">APARTMENT INVENTORY</span><h3>{NAME[activeCemetery]} niches by section</h3><p>Recorded slot counts by building section.</p></header>{activeNiches.length ? <div className="cpdo-niche-chart">{orderedNiches.map((row, index) => <div className="cpdo-niche-column" key={row.key} style={{ '--cpdo-delay': Math.min(index, 9) * 45 + 'ms' }} title={`${row.name}: ${row.counts.occupied} occupied, ${row.counts.available} available`}><b>{row.counts.total}</b><div className="cpdo-niche-bar" style={{ height: `${Math.max(8, row.counts.total / largestNiche * 100)}%` }}>{Object.entries(COLORS).map(([status, color]) => row.counts[status] > 0 && <span key={status} style={{ height: `${row.counts[status] / row.counts.total * 100}%`, background: color }} />)}</div><div className="cpdo-niche-name"><strong>{row.name}</strong><small>{NAME[activeCemetery]}</small></div></div>)}</div> : <p className="cpdo-empty">No recorded apartment niches yet.</p>}<Legend showPartial={false} /></section>
      <section className="planning-card cpdo-panel cpdo-ranked"><header><span className="cpdo-eyebrow">PRIORITY VIEW</span><h3>Top 6 most occupied niche sections</h3><p>Sections with at least five recorded niches.</p></header>{ranked.length ? <div className="cpdo-rank-list">{ranked.map((row, index) => <div key={row.key} style={{ '--cpdo-delay': index * 55 + 'ms' }}><span>{String(index + 1).padStart(2, '0')}</span><div><b>{row.name}</b><small>{NAME[row.code]} / {row.counts.occupied} of {row.counts.total} niches</small></div><strong>{row.counts.rate}%</strong></div>)}</div> : <p className="cpdo-empty">No section has at least five recorded niches yet.</p>}</section>
    </div>
    <p className="cpdo-method">Stack positions group niches by section and column, including sections without saved ground layouts. Stacks are not additional burial spaces. Niche occupancy = occupied niches / recorded niches; stacks with occupants include fully and partly occupied stacks, including occupied stacks with a niche under maintenance. A fully occupied stack has every niche occupied.</p>
  </div>;
}

export default memo(CPDOAnalytics);
