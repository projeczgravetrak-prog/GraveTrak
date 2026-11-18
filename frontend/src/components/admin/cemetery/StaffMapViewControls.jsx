import { useEffect, useId, useRef, useState } from 'react';
import { CemeteryLayoutIllustration } from '../../CemeteryLayoutPreview.jsx';
import './StaffMapLayout.css';

export default function StaffMapViewControls({ visible = false, cemetery, selection, onCemeteryChange, onOverview, onLocate, basemapTargetRef }) {
  const [open, setOpen] = useState(false);
  const chooser = useRef(null), trigger = useRef(null), options = useRef(null);
  const id = useId();
  useEffect(() => { setOpen(false); }, [visible, cemetery, selection]);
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
  return <div className="staff-map-view-controls" hidden={!visible} role="group" aria-label="Cemetery staff map view controls">
    <div className="staff-cemetery-selector" ref={chooser}>
      <button type="button" className="staff-cemetery-trigger" ref={trigger} title="Choose cemetery"
        aria-expanded={open} aria-controls={`${id}-cemeteries`} aria-haspopup="dialog" onClick={() => setOpen(value => !value)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="18" height="18" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
        <span>{cemetery === 'new' ? 'New Cemetery' : 'Old Cemetery'}</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
      </button>
      <div className="staff-cemetery-options" id={`${id}-cemeteries`} ref={options} hidden={!open} role="dialog" aria-label="Choose staff map cemetery">
        <p>Explore a cemetery</p>
        <div className="staff-cemetery-previews">
          {['old', 'new'].map(code => <button key={code} type="button" className="staff-cemetery-preview" aria-pressed={cemetery === code} onClick={() => {
            setOpen(false); trigger.current?.focus({ preventScroll: true });
            if (code !== cemetery) onCemeteryChange(code);
          }}>
            <span className="staff-cemetery-picture" aria-hidden="true"><CemeteryLayoutIllustration cemetery={code} compact /></span>
            <span className="staff-cemetery-caption">{code === 'new' ? 'New Cemetery' : 'Old Cemetery'}</span>
            {cemetery === code && <span className="staff-cemetery-check" aria-hidden="true">✓</span>}
          </button>)}
        </div>
      </div>
    </div>
    <button type="button" className="staff-map-icon-button" title="My location" aria-label="Show my location" onClick={() => { setOpen(false); onLocate(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="19" height="19" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
    </button>
    <button type="button" className="staff-map-icon-button" title="Cemetery overview" aria-label="Reset map view" onClick={() => { setOpen(false); onOverview(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="19" height="19" aria-hidden="true"><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/><circle cx="12" cy="12" r="3"/></svg>
    </button>
    <div className="staff-basemap-host" ref={basemapTargetRef} />
  </div>;
}
