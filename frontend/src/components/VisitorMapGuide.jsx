import { useEffect, useId, useRef, useState } from 'react';
import graveTrakLogo from '../assets/gravetrak-logo.svg';
import { visitorOpeningHours } from '../utils/user/visitorGuide.js';
import { VisitorMapIcon } from './VisitorMapSearch.jsx';

const cemeteryNames = { old: 'Old Cemetery', new: 'New Cemetery' };
const sectionStatuses = { active: 'Active section', planned: 'Planned section', maintenance: 'Under maintenance' };

export default function VisitorMapGuide({ open, onClose, onHome, cemetery, sections, selectedSection,
  selectedRecord, mapReady, onSelectSection, onFindGrave }) {
  const id = useId();
  const [expanded, setExpanded] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [officeOpen, setOfficeOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const hours = visitorOpeningHours(now);
  const visitInfo = useRef(null);
  const legend = useRef(null);
  const selectedKey = selectedSection?.key;
  const visibleSections = showAll ? sections : sections.slice(0, 3);

  useEffect(() => { setExpanded(selectedKey || null); }, [selectedKey, selectedRecord]);
  useEffect(() => {
    setShowAll(Boolean(selectedKey && sections.findIndex(section => section.key === selectedKey) >= 3));
  }, [cemetery, selectedKey, sections]);
  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, [open]);

  return <aside className={`pub-sidebar landing-sidebar ${open ? 'open' : ''}`} aria-label="Cemetery visitor guide" inert={open ? undefined : ''}>
    <div className="pub-sidebar-head">
      <button type="button" className="visitor-brand-link" onClick={onHome} aria-label="GraveTrak homepage">
        <img src={graveTrakLogo} alt="" /><span className="visitor-brand-copy"><strong>GraveTrak</strong><small>Lucena City cemeteries</small></span>
      </button>
      <button type="button" className="close-sidebar" aria-label="Close visitor guide" onClick={onClose}><VisitorMapIcon name="back" /></button>
    </div>
    <div className="visitor-guide-intro"><span className="visitor-eyebrow">Visitor guide</span><h2>Find your way around.</h2><p>Choose a section to explore its location.</p></div>
    <div className="visitor-quick-actions">
      <button type="button" onClick={onFindGrave}><VisitorMapIcon name="search" width="16" height="16" />Find a grave</button>
      <button type="button" aria-expanded={legendOpen} aria-controls={`${id}-legend`} onClick={() => {
        setLegendOpen(value => !value);
        requestAnimationFrame(() => legend.current?.scrollIntoView({ block: 'nearest' }));
      }}><VisitorMapIcon name="layers" width="16" height="16" />Map legend</button>
    </div>
    <nav className="landing-menu-section" aria-label="Explore cemetery sections">
      <div className="visitor-explore-heading"><span className="section-title">Explore the map</span><span>{cemeteryNames[cemetery]}</span></div>
      <p className="visitor-current-section" role="status">{selectedSection ? <>Viewing <strong>{selectedSection.title}</strong></> : 'Select a section or a grave on the map.'}</p>
      <div className={`visitor-section-list${showAll ? ' is-expanded' : ''}`}>
        {visibleSections.map(section => {
          const active = section.key === selectedKey;
          const isExpanded = expanded === section.key;
          const detailId = `${id}-${encodeURIComponent(section.key)}`;
          return <div key={section.key} className={`visitor-section-card${active ? ' is-active' : ''}`}>
            <button type="button" className="landing-menu-item" disabled={!mapReady} aria-expanded={isExpanded}
              aria-controls={detailId} aria-current={active ? 'location' : undefined} onClick={() => {
                setOfficeOpen(false);
                setExpanded(isExpanded ? null : section.key);
                if (!isExpanded) onSelectSection(section);
              }}>
              <span className="visitor-section-symbol">{section.title.match(/^Section ([A-Z])$/)?.[1] || <VisitorMapIcon name="pin" />}</span>
              <span className="visitor-section-copy"><span className="menu-label">{section.title}</span><span className="menu-sub">{active ? 'Selected on map' : 'View section on map'}</span></span>
              <VisitorMapIcon name="chevron" className={`visitor-section-arrow${isExpanded ? ' is-open' : ''}`} width="15" height="15" />
            </button>
            <div id={detailId} className="visitor-section-details" hidden={!isExpanded}>
              <div className="visitor-section-meta"><span>{cemeteryNames[section.cemetery]}</span><span>{sectionStatuses[section.properties.status] || 'Mapped section'}</span></div>
              {active && selectedRecord ? <p className="visitor-record-context"><VisitorMapIcon name="pin" width="15" height="15" /><span><small>Selected record</small><strong>{selectedRecord.status === 'occupied' && selectedRecord.name ? selectedRecord.name : selectedRecord.grave_id || selectedRecord.id || 'Grave on map'}</strong></span></p>
                : <p>Choose a grave inside the outlined section to view its details.</p>}
              <button type="button" className="visitor-recenter" disabled={!mapReady} onClick={() => onSelectSection(section)}><VisitorMapIcon name="pin" width="14" height="14" />Center on section</button>
            </div>
          </div>;
        })}
      </div>
      {!sections.length && <p className="visitor-no-sections">No mapped sections available in this cemetery yet.</p>}
      {sections.length > 3 && <button type="button" className="visitor-show-sections" aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>{showAll ? 'Show fewer sections' : `Show all ${sections.length} sections`}<VisitorMapIcon name="chevron" className={showAll ? 'is-open' : ''} width="14" height="14" /></button>}
      <div className={`visitor-section-card visitor-office-card${officeOpen ? ' is-open' : ''}`}>
        <button type="button" className="landing-menu-item" aria-expanded={officeOpen} aria-controls={`${id}-office`} onClick={() => setOfficeOpen(value => !value)}>
          <span className="visitor-section-symbol"><VisitorMapIcon name="office" /></span><span className="visitor-section-copy"><span className="menu-label">Main Office</span><span className="menu-sub">Administration &amp; assistance</span></span><VisitorMapIcon name="chevron" className={`visitor-section-arrow${officeOpen ? ' is-open' : ''}`} width="15" height="15" />
        </button>
        <div id={`${id}-office`} className="visitor-section-details" hidden={!officeOpen}><p>Get help with record inquiries, maintenance requests, and grave repairs. Ask cemetery staff for directions to the Main Office.</p><button type="button" className="visitor-recenter" onClick={() => {
          if (visitInfo.current) { visitInfo.current.open = true; visitInfo.current.scrollIntoView({ block: 'nearest' }); }
        }}><VisitorMapIcon name="clock" width="14" height="14" />View office hours</button></div>
      </div>
    </nav>
    <details className="visitor-hours visitor-disclosure" ref={visitInfo}>
      <summary><span><span className="visitor-hours-title">Plan your visit</span><span className={`visitor-open-status${hours.visiting ? ' is-open' : ''}`}><i />{hours.visiting ? 'Open now' : 'Outside visiting hours'}</span></span><VisitorMapIcon name="chevron" width="16" height="16" /></summary>
      <div className="visitor-disclosure-body">
        <div className="visitor-hours-row"><VisitorMapIcon name="clock" width="18" height="18" /><div><strong>Visiting hours</strong><p>6:00 AM – 6:00 PM<span>Open daily</span></p></div></div>
        <div className="visitor-hours-row"><VisitorMapIcon name="office" width="18" height="18" /><div><strong>Main Office hours <span className={`visitor-office-status${hours.office ? ' is-open' : ''}`}>{hours.office ? 'Open' : 'Closed'}</span></strong><p>8:00 AM – 5:00 PM<span>Monday to Friday</span></p></div></div>
        <p className="visitor-hours-note">Based on regular hours · Philippine time</p>
      </div>
    </details>
    <details id={`${id}-legend`} className="visitor-legend visitor-disclosure" ref={legend} open={legendOpen} onToggle={event => setLegendOpen(event.currentTarget.open)}>
      <summary><span>Map legend</span><VisitorMapIcon name="chevron" width="16" height="16" /></summary>
      <div className="visitor-disclosure-body"><ul><li><span className="visitor-legend-swatch is-mapped" />Mapped section / grave</li><li><span className="visitor-legend-swatch is-selected" />Selected section</li><li><span className="visitor-legend-swatch is-pathway" />Cemetery pathway</li></ul><p>Select a grave to check its record and status.</p></div>
    </details>
    <div className="landing-install-card"><span className="landing-install-icon"><VisitorMapIcon name="info" width="18" height="18" /></span><div className="landing-install-content"><div className="landing-install-title">Need a little help?</div><div className="landing-install-sub">Open Main Office above for visitor assistance and office hours.</div></div></div>
  </aside>;
}
