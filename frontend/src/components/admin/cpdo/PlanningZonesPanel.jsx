import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { planningSectionName, planningSectionSidebarId } from '../../../utils/shared/maps/planningSections.js';
import { PLANNING_PAGE_SIZE, planningBrowserItems, planningItemKey } from '../../../utils/cpdo/planningBrowser.js';
import SectionMeasurements from './SectionMeasurements.jsx';
import './PlanningZonesPanel.css';

const initialView = () => ({ tab: 'sections', filters: false, sections: { query: '', status: 'all', page: 0, selected: null }, pathways: { query: '', page: 0, selected: null } });
const pathwayId = key => `pathway-sidebar-${String(key).replace(/[^A-Za-z0-9_-]/g, '-')}`;

const PlanningZonesPanel = forwardRef(function PlanningZonesPanel({ cemetery, sections, pathways, capacities, normalize, collapsed, onCollapse, onNewSection, onNewPathway, drawing, onViewSection, onEditSection, onManageNiches, onArchiveSection, onViewPathway, onEditPathway, onArchivePathway, mapSection, mapStatus, onMapSection, onMapStatus, onClearMapFilters, onManageAll }, ref) {
  const [views, setViews] = useState({ old: initialView(), new: initialView() });
  const [pending, setPending] = useState(null);
  const [scrollTarget, setScrollTarget] = useState(null);
  const body = useRef(null);
  const scrolls = useRef(new Map());
  const tabs = useRef([]);
  const id = useId();
  const view = views[cemetery] || initialView();
  const kind = view.tab;
  const state = view[kind];
  const updateView = patch => setViews(current => ({ ...current, [cemetery]: { ...(current[cemetery] || initialView()), ...patch } }));
  const updateList = patch => setViews(current => {
    const currentView = current[cemetery] || initialView();
    return { ...current, [cemetery]: { ...currentView, [kind]: { ...currentView[kind], ...patch } } };
  });
  const items = useMemo(() => planningBrowserItems(kind === 'sections' ? sections : pathways, { kind, query: state.query, status: state.status }), [kind, sections, pathways, state.query, state.status]);
  const pages = Math.max(1, Math.ceil(items.length / PLANNING_PAGE_SIZE));
  const page = Math.min(state.page, pages - 1);
  const start = page * PLANNING_PAGE_SIZE;
  const visible = items.slice(start, start + PLANNING_PAGE_SIZE);
  const scrollKey = `${cemetery}:${kind}:${page}:${state.query}:${state.status || ''}`;
  const hasMapFilters = mapSection !== 'all' || mapStatus !== 'all';
  const clearMapFilters = () => onClearMapFilters();

  useImperativeHandle(ref, () => ({
    revealSection: (name, targetCemetery) => setPending({ kind: 'sections', key: name, cemetery: targetCemetery }),
    revealPathway: (key, targetCemetery) => setPending({ kind: 'pathways', key: String(key), cemetery: targetCemetery }),
  }), []);
  useEffect(() => {
    if (!pending || pending.cemetery !== cemetery) return;
    const all = planningBrowserItems(pending.kind === 'sections' ? sections : pathways, { kind: pending.kind });
    const index = all.findIndex(item => pending.kind === 'sections'
      ? planningSectionName(item.properties?.name).toLowerCase() === planningSectionName(pending.key).toLowerCase()
      : planningItemKey(item, pending.kind) === pending.key);
    if (index < 0) return;
    const key = planningItemKey(all[index], pending.kind);
    setViews(current => {
      const next = current[cemetery] || initialView();
      return { ...current, [cemetery]: { ...next, tab: pending.kind, [pending.kind]: { ...next[pending.kind], query: '', status: 'all', page: Math.floor(index / PLANNING_PAGE_SIZE), selected: key } } };
    });
    setScrollTarget(pending.kind === 'sections' ? planningSectionSidebarId(key, cemetery) : pathwayId(key));
    setPending(null);
  }, [pending, cemetery, sections, pathways]);
  useEffect(() => {
    if (collapsed || !body.current) return;
    const frame = requestAnimationFrame(() => {
      const panel = body.current;
      if (!panel) return;
      const card = scrollTarget && document.getElementById(scrollTarget);
      if (card && panel.contains(card)) {
        panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top;
        setScrollTarget(null);
      } else panel.scrollTop = scrolls.current.get(scrollKey) || 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollKey, collapsed, scrollTarget]);

  const switchTab = tab => updateView({ tab });
  return <section className="map-fab planning-zones-fab planning-browser" aria-label="Zones and pathways" style={{ width: collapsed ? 'auto' : 350, maxHeight: 'calc(100% - 110px)' }}>
    <header className="planning-browser-header">
      <div><h2>Zones</h2><p>{cemetery === 'new' ? 'New' : 'Old'} Cemetery / {sections.length} sections</p></div>
      <button type="button" className="btn btn-xs btn-ghost" onClick={onCollapse} aria-label={`${collapsed ? 'Expand' : 'Minimize'} Zones`} aria-expanded={!collapsed}>{collapsed ? '+' : '\u2212'}</button>
    </header>
    {!collapsed && <>
      <div className="planning-browser-toolbar">
        <div className="planning-browser-tabs" role="tablist" aria-label="Browse zoning items">
          {['sections', 'pathways'].map((tab, index) => <button key={tab} ref={node => { tabs.current[index] = node; }} type="button" role="tab" aria-selected={kind === tab} tabIndex={kind === tab ? 0 : -1} id={`${id}-${tab}-tab`} aria-controls={`${id}-results`} onClick={() => switchTab(tab)} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
            switchTab(next ? 'pathways' : 'sections'); tabs.current[next]?.focus();
          }}>{tab === 'sections' ? 'Sections' : 'Pathways'}<span>{tab === 'sections' ? sections.length : pathways.length}</span></button>)}
        </div>
        <div className="planning-browser-search">
          <label htmlFor={`${id}-search`}>Search {kind}</label>
          <input id={`${id}-search`} type="search" className="admin-select" aria-label={`Search ${kind}`} value={state.query} placeholder={kind === 'sections' ? 'Section name or zone code' : 'Pathway name or type'} onChange={event => updateList({ query: event.target.value, page: 0 })} />
        </div>
        <div className="planning-browser-shortcuts">
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={view.filters} aria-controls={`${id}-filters`} onClick={() => { updateView({ filters: !view.filters }); if (body.current) body.current.scrollTop = 0; }}>Filters{mapSection !== 'all' || mapStatus !== 'all' || state.status && state.status !== 'all' ? ' (active)' : ''}</button>
          <button type="button" className="btn btn-sm btn-primary" disabled={drawing} onClick={kind === 'sections' ? onNewSection : onNewPathway}>{kind === 'sections' ? '+ New Section' : '+ Draw Pathway'}</button>
        </div>
        {hasMapFilters && <div className="planning-browser-map-filter">
          <p role="status"><strong>Map:</strong> {mapSection === 'all' ? 'All sections' : mapSection}{mapStatus !== 'all' && <> / <span>{mapStatus}</span></>}</p>
          <button type="button" className="btn btn-sm btn-ghost planning-browser-clear-map" aria-label="Clear map filters" onClick={clearMapFilters}>Clear filters</button>
        </div>}
      </div>
      <div className="planning-browser-results" id={`${id}-results`} role="tabpanel" aria-labelledby={`${id}-${kind}-tab`} ref={body} onScroll={event => scrolls.current.set(scrollKey, event.currentTarget.scrollTop)}>
        {view.filters && <div id={`${id}-filters`} className="planning-browser-filters">
          {kind === 'sections' && <label>Section status<select className="admin-select" value={state.status} onChange={event => updateList({ status: event.target.value, page: 0 })}><option value="all">All section statuses</option><option value="active">Active</option><option value="planned">Planned</option><option value="maintenance">Maintenance</option></select></label>}
          <strong>Map display</strong>
          <label>Show section<select className="admin-select" value={mapSection} onChange={event => onMapSection(event.target.value)}><option value="all">All sections on map</option>{planningBrowserItems(sections, { kind: 'sections' }).map(zone => <option key={zone.id || zone.properties?.name} value={zone.properties?.name}>{zone.properties?.name}</option>)}</select></label>
          <label>Niche status<select className="admin-select" value={mapStatus} onChange={event => onMapStatus(event.target.value)}><option value="all">All statuses on map</option><option value="available">Available</option><option value="occupied">Occupied</option><option value="maintenance">Maintenance</option></select></label>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => { updateList({ status: 'all', page: 0 }); clearMapFilters(); }}>Reset filters</button>
        </div>}
        {!visible.length && <div className="planning-browser-empty" role="status">{state.query ? `No ${kind} match your search.` : `No ${kind} match the current filters.`}{(state.query || state.status && state.status !== 'all') && <button className="btn btn-sm btn-ghost" type="button" onClick={() => updateList({ query: '', status: 'all', page: 0 })}>Clear search and filters</button>}</div>}
        {visible.map(item => {
          const props = item.properties || {};
          const key = planningItemKey(item, kind);
          const selected = state.selected === key;
          const isSection = kind === 'sections';
          const capacity = isSection ? capacities.get(normalize(props.name)) : null;
          const status = item.isLegacySidebar || item.isLegacyPathway ? 'Existing' : props.status === 'planned' ? 'Planned' : props.status === 'maintenance' ? 'Maintenance' : isSection ? 'Active' : (props.pathway_type || 'Walkway').replaceAll('_', ' ');
          const itemId = isSection ? planningSectionSidebarId(props.name, cemetery) : pathwayId(key);
          return <article id={itemId} key={key} className={`planning-browser-card${selected ? ' selected' : ''}`}>
            <button type="button" className="planning-browser-card-summary" aria-expanded={selected} aria-controls={`${itemId}-actions`} onClick={() => updateList({ selected: selected ? null : key })}>
              <span className="planning-browser-card-heading"><strong>{props.name}</strong><span className={`planning-browser-status status-${props.status || 'active'}`}>{status}</span></span>
              {isSection ? <><span className="planning-browser-card-counts">{(capacity?.stacks || 0).toLocaleString()} stacks / {(capacity?.niche.total || 0).toLocaleString()} niches</span><small>{props.zone_code && props.zone_code !== 'EXISTING' ? `Code: ${props.zone_code}` : 'Existing cemetery section'}</small></> : <span className="planning-browser-card-counts">{props.width_meters} m wide</span>}
              <span className="planning-browser-card-hint">{selected ? 'Hide details' : isSection ? 'View size & actions' : 'Select to view actions'}<span aria-hidden="true">{selected ? '\u2303' : '\u2304'}</span></span>
            </button>
            {selected && <div className="planning-browser-card-actions" id={`${itemId}-actions`}>
              {isSection && <SectionMeasurements geometry={item.geometry}/>}
              {isSection && <p>{capacity?.niche.occupied || 0} occupied / {capacity?.niche.available || 0} available niches</p>}
              <button className="btn btn-sm btn-ghost" type="button" onClick={() => isSection ? onViewSection(item) : onViewPathway(item)}>View on Map</button>
              {isSection ? <><button type="button" className="btn btn-sm btn-ghost" onClick={() => onEditSection(item)}>Edit Section Details</button><button type="button" className="btn btn-sm btn-primary" onClick={() => onManageNiches(item)}>Manage Plots / Niches</button></> : <button type="button" className="btn btn-sm btn-primary" onClick={() => onEditPathway(item)}>Edit Pathway</button>}
              {!(isSection ? item.isLegacySidebar : item.isLegacyPathway) && <details className="planning-browser-more"><summary>More actions</summary><button type="button" className="btn btn-sm btn-ghost planning-browser-archive" onClick={() => isSection ? onArchiveSection(item) : onArchivePathway(item)}>{isSection ? 'Archive Section' : 'Archive Pathway'}</button></details>}
            </div>}
          </article>;
        })}
      </div>
      <footer className="planning-browser-footer">
        <p role="status">{items.length ? `${start + 1}-${Math.min(start + PLANNING_PAGE_SIZE, items.length)} of ${items.length} ${kind}` : `0 ${kind}`}</p>
        {pages > 1 && <nav className="planning-browser-pagination" aria-label={`${kind === 'sections' ? 'Section' : 'Pathway'} pages`}><button type="button" className="btn btn-sm btn-ghost" disabled={page === 0} onClick={() => updateList({ page: page - 1 })}>Previous</button><span>Page {page + 1} of {pages}</span><button type="button" className="btn btn-sm btn-ghost" disabled={page === pages - 1} onClick={() => updateList({ page: page + 1 })}>Next</button></nav>}
        {kind === 'sections' && <details className="planning-browser-more planning-browser-all"><summary>Other tools</summary><button type="button" className="btn btn-sm btn-ghost" onClick={onManageAll}>Manage all plots / niches</button></details>}
      </footer>
    </>}
  </section>;
});
export default PlanningZonesPanel;
