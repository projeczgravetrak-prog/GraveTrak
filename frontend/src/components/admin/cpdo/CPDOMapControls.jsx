import { useEffect, useId, useRef, useState } from 'react';
import { CemeteryLayoutIllustration } from '../../CemeteryLayoutPreview.jsx';
import './CPDOMapControls.css';

// Presentation only: the office workspace owns cemetery changes, geometry,
// filters and all drawing/save operations. Leaflet owns the basemap host.
export default function CPDOMapControls({ visible = false, cemetery, locked = false, onCemeteryChange, onOverview, basemapTargetRef }) {
  const [open, setOpen] = useState(false);
  const chooser = useRef(null), trigger = useRef(null), options = useRef(null);
  const id = useId();
  useEffect(() => { setOpen(false); }, [visible, cemetery, locked]);
  useEffect(() => {
    if (!open) return;
    options.current?.querySelector('button[aria-pressed="true"]')?.focus({ preventScroll: true });
    const outside = event => { if (!chooser.current?.contains(event.target)) setOpen(false); };
    const escape = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault(); setOpen(false); trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const lockMessage = 'Finish or cancel the current drawing or edit before switching cemeteries.';
  return <div className="map-fab cpdo-map-controls" hidden={!visible} role="group" aria-label="Planning map view controls">
    <div className="cpdo-cemetery-selector" ref={chooser}>
      <button type="button" className="cpdo-cemetery-trigger" ref={trigger} disabled={locked} title={locked ? lockMessage : 'Choose cemetery'}
        aria-expanded={open} aria-controls={`${id}-cemeteries`} aria-haspopup="dialog" onClick={() => { if (!locked) setOpen(value => !value); }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="18" height="18" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
        <span>{cemetery === 'new' ? 'New Cemetery' : 'Old Cemetery'}</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
      </button>
      <div className="cpdo-cemetery-options" id={`${id}-cemeteries`} ref={options} hidden={!open} role="dialog" aria-label="Choose planning cemetery">
        <p>Explore a cemetery</p>
        <div className="cpdo-cemetery-previews">
          {['old', 'new'].map(code => <button key={code} type="button" className="cpdo-cemetery-preview" aria-pressed={cemetery === code} disabled={locked}
            onClick={() => {
              if (locked) return;
              setOpen(false); trigger.current?.focus({ preventScroll: true });
              if (code !== cemetery) onCemeteryChange(code);
            }}>
            <span className="cpdo-cemetery-picture" aria-hidden="true"><CemeteryLayoutIllustration cemetery={code} compact /></span>
            <span className="cpdo-cemetery-caption">{code === 'new' ? 'New Cemetery' : 'Old Cemetery'}</span>
            {cemetery === code && <span className="cpdo-cemetery-check" aria-hidden="true">✓</span>}
          </button>)}
        </div>
      </div>
    </div>
    <button type="button" className="cpdo-overview-trigger" disabled={locked} title={locked ? lockMessage : 'Cemetery overview'} aria-label="Cemetery overview" onClick={() => { if (!locked) { setOpen(false); onOverview(); } }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="19" height="19" aria-hidden="true"><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/><circle cx="12" cy="12" r="3"/></svg>
    </button>
    <div className="cpdo-basemap-host" ref={basemapTargetRef} />
  </div>;
}
