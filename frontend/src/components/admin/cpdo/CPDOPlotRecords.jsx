import { useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { activeInventoryForZones, buildStackInventory, filterInventory, inventoryCsv, inventorySections, inventorySectionTotals } from '../../../utils/shared/inventory/cpdoInventory.js';
import CountUpNumber from './CountUpNumber.jsx';
import { inventoryStatusLabel } from '../../../utils/shared/inventory/inventoryStatus.js';
import './CPDONicheRecords.css';
import './CPDOPlotRecords.css';

const PAGE_SIZE = 10, SECTION_PAGE_SIZE = 6;
const compareReferences = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
const initialView = () => ({ section: 'all', kind: 'stack', status: 'all', search: '', sort: 'location', page: 1, more: false, sectionsOpen: false, sectionPage: 0 });
const kinds = { stack: 'Stack positions', niche: 'Individual niches' };
const kindKeys = Object.keys(kinds);
const labelStatus = (status, kind) => kind === 'stack'
  ? ({ partial: 'Partly occupied', occupied: 'Fully occupied', available: 'All niches available', maintenance: 'Has niche maintenance', other: 'Other status' }[status] || inventoryStatusLabel(status))
  : inventoryStatusLabel(status);

export default function CPDOPlotRecords({ active, inventoryRows, zones, cemetery, onCemeteryChange, onManage, onViewMap, onRefresh, error, ready = true }) {
  const [views, setViews] = useState({ old: initialView(), new: initialView() });
  const [refreshing, setRefreshing] = useState(false), [refreshError, setRefreshError] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);
  const root = useRef(null), dialog = useRef(null), returnFocus = useRef(null), scrolls = useRef(new Map());
  const resultsHeading = useRef(null), pageNavigationPending = useRef(false), tabs = useRef([]);
  const id = useId(), savedView = views[cemetery] || initialView();
  const view = kindKeys.includes(savedView.kind) ? savedView : { ...savedView, kind: 'stack', status: 'all', page: 1 };
  const update = patch => setViews(current => ({ ...current, [cemetery]: { ...(current[cemetery] || initialView()), ...patch } }));
  const changeFilter = patch => update({ ...patch, page: 1 });
  const rows = useMemo(() => activeInventoryForZones(inventoryRows, zones, cemetery).filter(row => row.kind === 'niche'), [inventoryRows, zones, cemetery]);
  const sectionNames = useMemo(() => inventorySections(rows, zones, cemetery), [rows, zones, cemetery]);
  const stacks = useMemo(() => buildStackInventory(rows), [rows]);
  const sectionTotals = useMemo(() => inventorySectionTotals(rows, sectionNames), [rows, sectionNames]);
  const typeCounts = useMemo(() => ({ stack: stacks.length, niche: rows.length }), [rows, stacks]);
  const source = view.kind === 'stack' ? stacks : rows;
  const search = useDeferredValue(view.search);
  const filtered = useMemo(() => {
    const matches = filterInventory(source, { cemetery, section: view.section, kind: view.kind, status: view.status, search });
    return view.sort === 'location' ? matches : matches.sort((a, b) => compareReferences(a.label, b.label) * (view.sort === 'reference-desc' ? -1 : 1));
  }, [source, cemetery, view.section, view.kind, view.status, search, view.sort]);
  const statuses = useMemo(() => view.kind === 'stack' ? ['available', 'occupied', 'partial', 'maintenance', 'other']
    : [...new Set(['available', 'occupied', 'reserved', 'maintenance', ...rows.filter(row => row.kind === view.kind).map(row => row.status).filter(Boolean)])], [rows, view.kind]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)), page = Math.min(view.page, pages), start = (page - 1) * PAGE_SIZE;
  const currentRows = filtered.slice(start, start + PAGE_SIZE);
  const selected = useMemo(() => [...stacks, ...rows].find(row => row.key === selectedKey), [stacks, rows, selectedKey]);
  const selectedNiches = useMemo(() => selected?.kind === 'stack' ? filterInventory(rows, { cemetery, kind: 'niche', section: selected.sectionName, column: String(selected.col) }) : [], [rows, cemetery, selected]);
  const selectedCounts = useMemo(() => selectedNiches.reduce((counts, row) => { counts[row.status] = (counts[row.status] || 0) + 1; return counts; }, {}), [selectedNiches]);
  const sectionPages = Math.max(1, Math.ceil(sectionTotals.length / SECTION_PAGE_SIZE));
  const sectionPage = Math.min(view.sectionPage, sectionPages - 1);
  const hasFilters = Boolean(view.search || view.section !== 'all' || view.status !== 'all' || view.sort !== 'location');
  useLayoutEffect(() => {
    const panel = root.current;
    if (!panel?.getClientRects().length) return;
    if (pageNavigationPending.current && resultsHeading.current) {
      panel.scrollTop += resultsHeading.current.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
      scrolls.current.set(cemetery, panel.scrollTop); pageNavigationPending.current = false;
    } else panel.scrollTop = scrolls.current.get(cemetery) || 0;
  });
  useLayoutEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
    else if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  const refresh = async () => {
    setRefreshing(true); setRefreshError('');
    try { await onRefresh(); } catch (err) { setRefreshError(err.message); }
    finally { setRefreshing(false); }
  };
  // The workspace already loads inventory on entry. Refresh only when a snapshot exists.
  useEffect(() => { if (active && ready) refresh(); }, [active]);
  const changePage = nextPage => { pageNavigationPending.current = true; update({ page: nextPage }); };
  const switchKind = kind => changeFilter({ kind, status: 'all' });
  const clearFilters = () => changeFilter({ section: 'all', status: 'all', search: '', sort: 'location' });
  const closeDetails = () => { dialog.current?.close(); setSelectedKey(null); };
  const download = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', inventoryCsv(filtered)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = `cpdo-${cemetery}-plot-records.csv`;
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const identity = row => <div className="cpdo-niche-identity"><strong>{row.label}</strong><small>{row.kind === 'stack' ? 'Stack position' : 'Apartment niche'}</small>{row.kind !== 'stack' && row.name && <small>{row.name}</small>}</div>;
  const location = row => <div className="cpdo-niche-location"><strong>{row.sectionName}</strong><span>{row.positionLabel}</span></div>;
  const capacity = row => <div className="cpdo-niche-location"><strong>{row.kind === 'stack' ? `${row.counts.total} niches` : '1 individual niche'}</strong>{row.kind === 'stack' && <span>{row.counts.available} available · {row.counts.occupied} occupied</span>}</div>;
  const badge = row => <span className={`cpdo-niche-status ${row.status}`}>{labelStatus(row.status, row.kind)}</span>;
  const actions = row => <div className="cpdo-niche-row-actions"><button type="button" className="btn btn-sm btn-ghost" aria-label={`View details for ${row.label} in ${row.sectionName}`} onClick={event => { returnFocus.current = event.currentTarget; setSelectedKey(row.key); }}>View Details</button><button type="button" className="cpdo-niche-layout-link" aria-label={`View ${row.label} in ${row.sectionName} on map`} onClick={() => onViewMap(row)}>View on Map <span aria-hidden="true">↗</span></button></div>;

  return <div className="scroll-panel cpdo-niche-records cpdo-records" ref={root} onScroll={event => { if (event.currentTarget.getClientRects().length) scrolls.current.set(cemetery, event.currentTarget.scrollTop); }}>
    <header className="page-hdr cpdo-niche-header"><div><span className="cpdo-niche-eyebrow">Cemetery records</span><h1 className="page-title">Plot Records</h1><p className="page-sub">Review stack positions and their individual apartment niches.</p></div><label className="cpdo-niche-cemetery">Cemetery<select value={cemetery} onChange={event => onCemeteryChange(event.target.value)}><option value="old">Old Cemetery</option><option value="new">New Cemetery</option></select></label></header>
    <section className="cpdo-niche-summary cpdo-records-summary" aria-label="Plot inventory totals">
      {Object.entries(kinds).map(([kind, label]) => <button key={kind} type="button" className={`cpdo-niche-stat ${kind}`} aria-pressed={view.kind === kind} disabled={!ready} onClick={() => switchKind(kind)}><span>{label}</span><strong>{ready ? <CountUpNumber value={typeCounts[kind]} ready={ready} resetKey={cemetery} /> : '—'}</strong><small>{view.kind === kind ? 'Selected' : 'View records'}<span aria-hidden="true">→</span></small></button>)}
      <button type="button" className="cpdo-niche-stat sections" aria-expanded={view.sectionsOpen} aria-controls={`${id}-sections`} disabled={!ready} onClick={() => update({ sectionsOpen: !view.sectionsOpen })}><span>Current sections</span><strong>{ready ? <CountUpNumber value={sectionTotals.length} ready={ready} resetKey={cemetery} /> : '—'}</strong><small>{view.sectionsOpen ? 'Hide section counts' : 'View section counts'}<span aria-hidden="true">{view.sectionsOpen ? '−' : '+'}</span></small></button>
    </section>
    <p className="cpdo-niche-totals-note">Totals cover all current sections in {cemetery === 'new' ? 'New' : 'Old'} Cemetery. Each stack position groups its individual niches across floors and slots.</p>
    {view.sectionsOpen && <section className="cpdo-records-sections" id={`${id}-sections`} aria-label="Stack positions by section"><div className="cpdo-records-section-heading"><div><h2>Stack positions by section</h2><p>Select a section to view its stacks.</p></div><button type="button" className="btn btn-ghost btn-sm" onClick={() => update({ sectionsOpen: false })}>Close counts</button></div><div className="cpdo-records-section-grid">{sectionTotals.slice(sectionPage * SECTION_PAGE_SIZE, (sectionPage + 1) * SECTION_PAGE_SIZE).map(item => <button type="button" key={item.name} onClick={() => changeFilter({ kind: 'stack', section: item.name, status: 'all', search: '', sectionsOpen: false })}><strong>{item.name}</strong><span>{item.stacks.toLocaleString()} stacks · {item.niche.total.toLocaleString()} niches</span></button>)}</div>{sectionPages > 1 && <nav className="cpdo-records-section-pages" aria-label="Section count pages"><button type="button" className="btn btn-sm btn-ghost" disabled={sectionPage === 0} onClick={() => update({ sectionPage: sectionPage - 1 })}>Previous sections</button><span>{sectionPage + 1} of {sectionPages}</span><button type="button" className="btn btn-sm btn-ghost" disabled={sectionPage >= sectionPages - 1} onClick={() => update({ sectionPage: sectionPage + 1 })}>Next sections</button></nav>}</section>}
    <section className="cpdo-niche-directory" aria-label="Plot record directory" aria-busy={!ready || refreshing}>
      <div className="cpdo-niche-directory-header"><div><h2>Find plot records</h2><p>Search by reference, section, position, or occupant.</p></div><div className="cpdo-records-toolbar-actions"><button type="button" className="btn btn-ghost btn-sm" disabled={refreshing} onClick={refresh}>{refreshing ? 'Refreshing…' : 'Refresh Records'}</button><button type="button" className="btn btn-ghost btn-sm" disabled={!ready || !filtered.length} onClick={download}>Export filtered CSV</button></div></div>
      <div className="cpdo-records-type-tabs" role="tablist" aria-label="Plot record type">{Object.entries(kinds).map(([kind, label], index) => <button key={kind} ref={node => { tabs.current[index] = node; }} type="button" role="tab" aria-selected={view.kind === kind} tabIndex={view.kind === kind ? 0 : -1} id={`${id}-${kind}-tab`} aria-controls={`${id}-results`} onClick={() => switchKind(kind)} onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? kindKeys.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : kindKeys.length - 1)) % kindKeys.length; switchKind(kindKeys[next]); tabs.current[next]?.focus(); }}>{label}</button>)}</div>
      <div className="cpdo-niche-filters cpdo-records-filters"><label className="cpdo-niche-search">Search records<input type="search" value={view.search} onChange={event => changeFilter({ search: event.target.value })} placeholder="Reference, section, or occupant" /></label><label>Section<select value={view.section} onChange={event => changeFilter({ section: event.target.value })}><option value="all">All sections ({sectionNames.length})</option>{sectionNames.map(name => <option key={name}>{name}</option>)}</select></label><label>Status<select value={view.status} onChange={event => changeFilter({ status: event.target.value })}><option value="all">All statuses</option>{statuses.map(status => <option key={status} value={status}>{labelStatus(status, view.kind)}</option>)}</select></label></div>
      <div className="cpdo-niche-filter-tools"><button type="button" className="btn btn-sm btn-ghost" aria-expanded={view.more} aria-controls={`${id}-more`} onClick={() => update({ more: !view.more })}>{view.more ? 'Fewer filters' : 'More filters'}{view.sort !== 'location' ? ' (active)' : ''}</button>{hasFilters && <button type="button" className="cpdo-niche-clear" onClick={clearFilters}>Clear filters</button>}</div>
      {view.more && <div className="cpdo-niche-more-filters" id={`${id}-more`}><label>Sort by<select value={view.sort} onChange={event => changeFilter({ sort: event.target.value })}><option value="location">Section / position</option><option value="reference">Reference A–Z</option><option value="reference-desc">Reference Z–A</option></select></label></div>}
      {hasFilters && <div className="cpdo-niche-filter-chips" aria-label="Active filters">{[['search', view.search && `Search: ${view.search}`], ['section', view.section !== 'all' && view.section], ['status', view.status !== 'all' && labelStatus(view.status, view.kind)], ['sort', view.sort !== 'location' && (view.sort === 'reference' ? 'Reference A–Z' : 'Reference Z–A')]].filter(([, label]) => label).map(([key, label]) => <button type="button" key={key} aria-label={`Remove ${label} filter`} onClick={() => changeFilter({ [key]: key === 'sort' ? 'location' : key === 'search' ? '' : 'all' })}>{label}<span aria-hidden="true">×</span></button>)}</div>}
      {(error || refreshError) && <div role="alert" className="cpdo-niche-error">{refreshError || error}</div>}
      <div role="tabpanel" id={`${id}-results`} aria-labelledby={`${id}-${view.kind}-tab`}>
        <div className="cpdo-niche-results-heading" ref={resultsHeading}><span role="status">{!ready ? 'Loading plot records…' : `${filtered.length.toLocaleString()} matching ${kinds[view.kind].toLowerCase()}`}</span><span>10 per page</span></div>
        {ready && filtered.length ? <><div className="cpdo-niche-table cpdo-records-table"><table><thead><tr>{['Reference / Type', 'Location', 'Inventory', 'Status', 'Actions'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{currentRows.map(row => <tr key={row.key}><td>{identity(row)}</td><td>{location(row)}</td><td>{capacity(row)}</td><td>{badge(row)}</td><td>{actions(row)}</td></tr>)}</tbody></table></div><div className="cpdo-niche-mobile-records">{currentRows.map(row => <article className="cpdo-niche-mobile-card" key={row.key}><div className="cpdo-niche-mobile-heading">{identity(row)}{badge(row)}</div>{location(row)}<div className="cpdo-records-mobile-capacity">{capacity(row)}</div>{actions(row)}</article>)}</div></> : ready && <div className="cpdo-niche-empty"><strong>No matching {kinds[view.kind].toLowerCase()}</strong><p>Try another record type, section, status, or reference.</p>{hasFilters && <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>Clear filters</button>}</div>}
      </div>
      <footer className="cpdo-niche-pagination"><span>{filtered.length && ready ? `${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} of ${filtered.length.toLocaleString()} records` : '0 records'}</span><nav aria-label="Plot record pages"><button type="button" className="btn btn-ghost btn-sm" disabled={page === 1 || !ready} onClick={() => changePage(page - 1)}>Previous</button><span>Page {page} of {pages.toLocaleString()}</span><button type="button" className="btn btn-ghost btn-sm" disabled={page >= pages || !ready} onClick={() => changePage(page + 1)}>Next</button></nav></footer>
    </section>
    <p className="cpdo-niche-record-note">Export includes all matching records across pages. Each individual niche retains its own floor and Slot A/B position.</p>
    <dialog ref={dialog} className="cpdo-niche-details cpdo-plot-details" aria-labelledby={`${id}-details-title`} onClose={() => { setSelectedKey(null); returnFocus.current?.focus({ preventScroll: true }); }} onClick={event => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDetails(); } }}>
      {selected && <><header><div><span className="cpdo-niche-eyebrow">{kinds[selected.kind]}</span><h2 id={`${id}-details-title`}>{selected.kind === 'stack' ? 'Stack details' : 'Niche details'}</h2></div><button type="button" className="btn btn-ghost btn-sm" autoFocus aria-label="Close plot details" onClick={closeDetails}>Close</button></header>
        <div className="cpdo-niche-details-body"><div className="cpdo-niche-details-reference"><strong>{selected.label}</strong>{badge(selected)}</div><section><h3>Location</h3><dl>{[['Cemetery', cemetery === 'new' ? 'New Cemetery' : 'Old Cemetery'], ['Section', selected.sectionName], ...(selected.kind === 'stack' ? [['Column', selected.col], ['Recorded floors', selected.floors.join(', ')]] : [['Floor', selected.floor], ['Column', selected.col], ['Slot', Number(selected.slot_index || 1) === 2 ? 'B' : 'A']])].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
          {selected.kind === 'stack' ? <section><h3>{selected.counts.total} individual niches in this stack</h3><dl>{['available', 'occupied', 'reserved', 'maintenance', ...Object.keys(selectedCounts).filter(key => !['available', 'occupied', 'reserved', 'maintenance'].includes(key))].map(status => <div key={status}><dt>{labelStatus(status, 'niche')}</dt><dd>{selectedCounts[status] || 0}</dd></div>)}</dl><p>Counts cover the recorded niches across this column's floors and slots.</p></section> : <section><h3>Record details</h3><dl><div><dt>Record ID</dt><dd>{selected.id}</dd></div><div><dt>Type</dt><dd>Individual apartment niche</dd></div></dl>{selected.name && <p>{selected.name}</p>}</section>}
        </div><footer><button type="button" className="btn btn-ghost btn-sm" onClick={() => { closeDetails(); onViewMap(selected); }}>View on Map</button><button type="button" className="btn btn-primary btn-sm" onClick={() => { closeDetails(); onManage(selected); }}>{selected.kind === 'stack' ? 'View niches' : 'Manage record'}</button></footer></>}
    </dialog>
  </div>;
}
