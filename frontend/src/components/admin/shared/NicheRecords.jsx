import { useDeferredValue, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { memorialLabel } from '../cemetery/ApartmentNicheWall.jsx';
import { compareInventorySections } from '../../../utils/shared/inventory/cpdoInventory.js';
import { ASSIGNED_STATUS_LABEL, inventoryStatusLabel as statusLabel } from '../../../utils/shared/inventory/inventoryStatus.js';
import { emptyNicheRecordView, NICHE_RECORD_STATUSES, NICHE_RECORDS_PAGE_SIZE, nicheRecordCounts, selectNicheRecords } from '../../../utils/shared/inventory/nicheRecords.js';
// Keep the existing CPDO styles so every office uses the same records layout.
import '../cpdo/CPDONicheRecords.css';

const peopleFor = slot => String(slot.name || '').split(/,\s*(?!\d)/).filter(name => name.trim()).map(name => memorialLabel({ name }));
const sortName = slot => memorialLabel(slot).name;
const slotLetter = slot => Number(slot.slot_index || 1) === 2 ? 'B' : 'A';
const csvCell = value => {
  const text = String(value ?? '');
  return `"${(/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
};
const summaryLabels = { total: 'Total niches', available: 'Available', occupied: 'Occupied', reserved: ASSIGNED_STATUS_LABEL, maintenance: 'Maintenance' };

export default function NicheRecords({ slots, cemetery, onCemeteryChange, onViewNiche, onViewMap, onManage, getSide, getColumn, ready, error, onRefresh }) {
  const [views, setViews] = useState({ old: emptyNicheRecordView(), new: emptyNicheRecordView() });
  const [selectedId, setSelectedId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const root = useRef(null), dialog = useRef(null), returnFocus = useRef(null), scrolls = useRef(new Map());
  const resultsHeading = useRef(null), pageNavigationPending = useRef(false);
  const id = useId();
  const view = views[cemetery] || emptyNicheRecordView();
  const update = patch => setViews(current => ({ ...current, [cemetery]: { ...(current[cemetery] || emptyNicheRecordView()), ...patch } }));
  const changeFilter = patch => update({ ...patch, page: 1 });
  const inventory = useMemo(() => slots.filter(slot => slot.cemeteryMap === cemetery), [slots, cemetery]);
  const counts = useMemo(() => nicheRecordCounts(slots, cemetery), [slots, cemetery]);
  const sections = useMemo(() => [...new Set(inventory.map(slot => slot.section))].sort(compareInventorySections), [inventory]);
  const floors = useMemo(() => [...new Set(inventory.filter(slot => !view.section || slot.section === view.section).map(slot => Number(slot.floor)))].filter(value => value > 0 && Number.isFinite(value)).sort((a, b) => a - b), [inventory, view.section]);
  const statuses = useMemo(() => [...new Set([...NICHE_RECORD_STATUSES, ...inventory.map(slot => slot.status).filter(Boolean)])], [inventory]);
  const query = useDeferredValue(view.query);
  const rows = useMemo(() => selectNicheRecords(inventory, { ...view, query, cemetery }, sortName), [inventory, cemetery, query, view.section, view.floor, view.status, view.sort]);
  const pages = Math.max(1, Math.ceil(rows.length / NICHE_RECORDS_PAGE_SIZE));
  const page = Math.min(view.page, pages), start = (page - 1) * NICHE_RECORDS_PAGE_SIZE;
  const currentRows = rows.slice(start, start + NICHE_RECORDS_PAGE_SIZE);
  const selected = inventory.find(slot => slot.id === selectedId);
  const people = selected ? peopleFor(selected) : [];
  const hasFilters = Boolean(view.query || view.section || view.floor || view.status || view.sort !== 'location');
  const scrollKey = cemetery;
  // DeferredPanelContent retains this page while hidden. Restore after each
  // visible render, including the return from a niche, without storing inventory.
  useLayoutEffect(() => {
    const panel = root.current;
    if (!panel?.getClientRects().length) return;
    if (pageNavigationPending.current && resultsHeading.current) {
      panel.scrollTop += resultsHeading.current.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
      scrolls.current.set(scrollKey, panel.scrollTop);
      pageNavigationPending.current = false;
    } else panel.scrollTop = scrolls.current.get(scrollKey) || 0;
  });
  useLayoutEffect(() => {
    const drawer = dialog.current;
    if (selected && !drawer.open) drawer.showModal();
    else if (!selected && drawer.open) drawer.close();
  }, [selected]);
  const clearFilters = () => update({ ...emptyNicheRecordView(), more: view.more });
  const changePage = nextPage => { pageNavigationPending.current = true; update({ page: nextPage }); };
  const openDetails = (slot, event) => { returnFocus.current = event.currentTarget; setSelectedId(slot.id); };
  const closeDetails = () => { dialog.current?.close(); setSelectedId(null); };
  const refresh = async () => {
    setRefreshing(true); setRefreshError('');
    try { await onRefresh(); } catch (err) { setRefreshError(err.message); }
    finally { setRefreshing(false); }
  };
  const exportRecords = () => {
    const data = [['Niche ID', 'Occupant name', 'Death date (as recorded)', 'Cemetery', 'Section', 'Side', 'Floor', 'Column', 'Slot', 'Status', 'Details']];
    for (const slot of rows) {
      const occupants = peopleFor(slot);
      for (const person of occupants.length ? occupants : [{ name: '', deathDate: '' }]) {
        data.push([slot.id, person.name, person.deathDate, cemetery === 'new' ? 'New Cemetery' : 'Old Cemetery', slot.section, getSide(slot), slot.floor, getColumn(slot), slotLetter(slot), statusLabel(slot.status),
          slot.status === 'occupied' && (!person.name || !person.deathDate) ? 'Incomplete details' : '']);
      }
    }
    const url = URL.createObjectURL(new Blob(['\uFEFF' + data.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = `gravetrak-${cemetery}-niche-records.csv`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const identity = slot => {
    const names = peopleFor(slot);
    return <div className="cpdo-niche-identity">
      {names.length ? names.map((person, index) => <strong key={index}>{person.name}</strong>) : <strong className="cpdo-niche-no-name">{slot.status === 'occupied' ? 'Name not recorded' : 'No occupant'}</strong>}
      <small>{slot.id}</small>
      {slot.status === 'occupied' && (!names.length || names.some(person => !person.name || !person.deathDate)) && <span className="cpdo-niche-incomplete">Incomplete details</span>}
    </div>;
  };
  const location = slot => <div className="cpdo-niche-location"><strong>{slot.section}</strong><span>Floor {slot.floor} · Column {getColumn(slot)} · Slot {slotLetter(slot)}</span><small>{getSide(slot)}</small></div>;
  const deathDates = slot => {
    const names = peopleFor(slot);
    return names.length ? names.map((person, index) => <span className="cpdo-niche-date" key={index}>{person.deathDate || 'Not recorded'}</span>) : <span className="cpdo-niche-muted">—</span>;
  };
  const badge = slot => <span className={`cpdo-niche-status ${slot.status}`}>{statusLabel(slot.status)}</span>;
  const actions = slot => <div className="cpdo-niche-row-actions">
    <button type="button" className="btn btn-sm btn-ghost" onClick={event => openDetails(slot, event)} aria-label={`View details for ${slot.id}`}>View Details</button>
    <button type="button" className="cpdo-niche-layout-link" onClick={() => onViewNiche(slot)} aria-label={`View niche ${slot.id}`}>View Niche <span aria-hidden="true">↗</span></button>
    {onViewMap && <button type="button" className="cpdo-niche-layout-link" onClick={() => onViewMap(slot)} aria-label={`View ${slot.id} on map`}>View Map <span aria-hidden="true">↗</span></button>}
  </div>;

  return <div className="scroll-panel cpdo-niche-records" ref={root} onScroll={event => { if (event.currentTarget.getClientRects().length) scrolls.current.set(scrollKey, event.currentTarget.scrollTop); }}>
    <header className="page-hdr cpdo-niche-header">
      <div><span className="cpdo-niche-eyebrow">Cemetery records</span><h1 className="page-title">Niche Records</h1><p className="page-sub">Find a record, review its details, or open its exact niche.</p></div>
      <label className="cpdo-niche-cemetery">Cemetery<select value={cemetery} onChange={event => onCemeteryChange(event.target.value)}><option value="old">Old Cemetery</option><option value="new">New Cemetery</option></select></label>
    </header>
    <section className="cpdo-niche-summary" aria-label="Cemetery niche totals">
      {Object.entries(summaryLabels).map(([key, label]) => <button type="button" key={key} className={`cpdo-niche-stat ${key}`} aria-pressed={view.status === (key === 'total' ? '' : key)} disabled={!ready} onClick={() => changeFilter({ status: key === 'total' ? '' : key })}>
        <span>{label}</span><strong>{ready ? counts[key].toLocaleString() : '—'}</strong><small>{view.status === (key === 'total' ? '' : key) ? 'Selected' : 'View records'} <span aria-hidden="true">→</span></small>
      </button>)}
    </section>
    <p className="cpdo-niche-totals-note">Totals cover all niches in {cemetery === 'new' ? 'New' : 'Old'} Cemetery. Select a card to filter by status.</p>
    <section className="cpdo-niche-directory" aria-label="Niche directory" aria-busy={!ready && !error}>
      <div className="cpdo-niche-directory-header"><div><h2>Find niche records</h2><p>Search by name, niche ID, or location.</p></div><button type="button" className="btn btn-ghost btn-sm" disabled={!ready || !rows.length} onClick={exportRecords}>Export filtered CSV</button></div>
      <div className="cpdo-niche-filters">
        <label className="cpdo-niche-search">Search records<input type="search" value={view.query} onChange={event => changeFilter({ query: event.target.value })} placeholder="Name, niche ID, or section" /></label>
        <label>Section<select value={view.section} onChange={event => changeFilter({ section: event.target.value, floor: '' })}><option value="">All sections</option>{sections.map(section => <option key={section}>{section}</option>)}</select></label>
        <label>Status<select value={view.status} onChange={event => changeFilter({ status: event.target.value })}><option value="">All statuses</option>{statuses.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>
      </div>
      <div className="cpdo-niche-filter-tools"><button type="button" className="btn btn-sm btn-ghost" aria-expanded={view.more} aria-controls={`${id}-more`} onClick={() => update({ more: !view.more })}>{view.more ? 'Fewer filters' : 'More filters'}{view.floor || view.sort !== 'location' ? ' (active)' : ''}</button>{hasFilters && <button type="button" className="cpdo-niche-clear" onClick={clearFilters}>Clear filters</button>}</div>
      {view.more && <div className="cpdo-niche-more-filters" id={`${id}-more`}><label>Floor<select value={view.floor} onChange={event => changeFilter({ floor: event.target.value })}><option value="">All floors</option>{floors.map(floor => <option key={floor} value={floor}>Floor {floor}</option>)}</select></label><label>Sort by<select value={view.sort} onChange={event => changeFilter({ sort: event.target.value })}><option value="location">Section / floor / column</option><option value="name">Name A–Z</option><option value="name-desc">Name Z–A</option></select></label></div>}
      {hasFilters && <div className="cpdo-niche-filter-chips" aria-label="Active filters">{[
        ['query', view.query && `Search: ${view.query}`], ['section', view.section], ['status', view.status && statusLabel(view.status)], ['floor', view.floor && `Floor ${view.floor}`], ['sort', view.sort !== 'location' && (view.sort === 'name' ? 'Name A–Z' : 'Name Z–A')],
      ].filter(([, label]) => label).map(([key, label]) => <button type="button" key={key} aria-label={`Remove ${label} filter`} onClick={() => changeFilter({ [key]: key === 'sort' ? 'location' : '', ...(key === 'section' ? { floor: '' } : {}) })}>{label}<span aria-hidden="true">×</span></button>)}</div>}
      <div className="cpdo-niche-results-heading" ref={resultsHeading}><span role="status">{!ready ? 'Loading niche records…' : `${rows.length.toLocaleString()} matching niches`}</span><span>10 per page</span></div>
      {(error || refreshError) && <div className="cpdo-niche-error" role="alert">{refreshError || error}<button type="button" className="btn btn-sm btn-ghost" disabled={refreshing} onClick={refresh}>{refreshing ? 'Refreshing…' : 'Retry loading records'}</button></div>}
      {ready && rows.length > 0 ? <>
        <div className="cpdo-niche-table"><table aria-label="Niche records"><thead><tr>{['Name / Niche ID', 'Location', 'Death Date', 'Status', 'Actions'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{currentRows.map(slot => <tr key={slot.id}><td>{identity(slot)}</td><td>{location(slot)}</td><td>{deathDates(slot)}</td><td>{badge(slot)}</td><td>{actions(slot)}</td></tr>)}</tbody></table></div>
        <div className="cpdo-niche-mobile-records">{currentRows.map(slot => <article className="cpdo-niche-mobile-card" key={slot.id}><div className="cpdo-niche-mobile-heading">{identity(slot)}{badge(slot)}</div>{location(slot)}<div className="cpdo-niche-mobile-dates"><span>Death date</span><div>{deathDates(slot)}</div></div>{actions(slot)}</article>)}</div>
      </> : ready && <div className="cpdo-niche-empty"><strong>{inventory.length ? 'No matching niche records' : 'No niche records yet'}</strong><p>{inventory.length ? 'Try another name, section, or status.' : 'There are no recorded niches in this cemetery.'}</p>{hasFilters && <button type="button" className="btn btn-sm btn-ghost" onClick={clearFilters}>Clear filters</button>}</div>}
      <footer className="cpdo-niche-pagination"><span>{ready && rows.length ? `${start + 1}–${Math.min(start + NICHE_RECORDS_PAGE_SIZE, rows.length)} of ${rows.length.toLocaleString()} niches` : '0 records'}</span><nav aria-label="Niche record pages"><button type="button" className="btn btn-sm btn-ghost" disabled={page <= 1 || !ready} onClick={() => changePage(page - 1)}>Previous</button><span>Page {page} of {pages.toLocaleString()}</span><button type="button" className="btn btn-sm btn-ghost" disabled={page >= pages || !ready} onClick={() => changePage(page + 1)}>Next</button></nav></footer>
    </section>
    <p className="cpdo-niche-record-note">Death dates are shown as recorded. Missing details do not change niche occupancy. CSV export includes every matching record across pages.</p>
    <dialog ref={dialog} className="cpdo-niche-details" aria-labelledby={`${id}-details-title`} onClose={() => { setSelectedId(null); returnFocus.current?.focus({ preventScroll: true }); }} onClick={event => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDetails(); } }}>
      {selected && <><header><div><span className="cpdo-niche-eyebrow">Niche record</span><h2 id={`${id}-details-title`}>Niche details</h2></div><button type="button" className="btn btn-sm btn-ghost" autoFocus aria-label="Close niche details" onClick={closeDetails}>Close</button></header>
        <div className="cpdo-niche-details-body"><div className="cpdo-niche-details-reference"><strong>{selected.id}</strong>{badge(selected)}</div><section><h3>Location</h3><dl>{[['Cemetery', cemetery === 'new' ? 'New Cemetery' : 'Old Cemetery'], ['Section', selected.section], ['Side', getSide(selected)], ['Floor', selected.floor], ['Column', getColumn(selected)], ['Slot', slotLetter(selected)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
          <section><h3>{selected.status === 'reserved' ? 'Assigned occupant details' : 'Occupant details'}</h3>{people.length ? people.map((person, index) => <div className="cpdo-niche-person" key={index}><strong>{person.name || 'Name not recorded'}</strong><span>Death date: {person.deathDate || 'Not recorded'}</span></div>) : <p>{selected.status === 'occupied' ? 'Occupant name has not been recorded.' : 'No occupant recorded for this niche.'}</p>}{selected.status === 'occupied' && (!people.length || people.some(person => !person.deathDate)) && <p className="cpdo-niche-details-note">Some occupant details are missing. This niche remains occupied.</p>}</section>
        </div><footer><button type="button" className="btn btn-sm btn-ghost" onClick={() => { closeDetails(); onViewNiche(selected); }}>View Niche</button>{onViewMap && <button type="button" className="btn btn-sm btn-ghost" onClick={() => { closeDetails(); onViewMap(selected); }}>View Map</button>}{onManage && <button type="button" className="btn btn-sm btn-primary" onClick={() => { closeDetails(); onManage(selected); }}>Manage record</button>}</footer></>}
    </dialog>
  </div>;
}
