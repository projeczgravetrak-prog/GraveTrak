import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { CemeteryLayoutIllustration } from './CemeteryLayoutPreview.jsx';
import './PublicMapControls.css';

export default function PublicMapControls({ visible = false, cemetery, selectionKey, onCemeteryChange, onLocate, onResetView, guide, basemapTargetRef }) {
  const [openPanel, setOpenPanel] = useState(null);
  const toolsRef = useRef(null), triggers = useRef({}), panels = useRef({});
  const id = useId();
  useLayoutEffect(() => {
    const tools = toolsRef.current;
    if (!tools) return;
    const screen = tools.closest('#screen-public');
    const measure = () => screen?.style.setProperty('--public-map-tools-height', `${Math.ceil(tools.getBoundingClientRect().height)}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tools);
    return () => { observer.disconnect(); screen?.style.removeProperty('--public-map-tools-height'); };
  }, [visible]);
  useEffect(() => { setOpenPanel(null); }, [visible, selectionKey, cemetery]);
  useEffect(() => {
    if (!openPanel) return;
    panels.current[openPanel]?.querySelector('button')?.focus({ preventScroll: true });
    const outside = event => { if (!toolsRef.current?.contains(event.target)) setOpenPanel(null); };
    const escape = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault(); setOpenPanel(null);
      triggers.current[openPanel]?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [openPanel]);
  const toggle = name => setOpenPanel(current => current === name ? null : name);
  const close = () => { setOpenPanel(null); triggers.current[openPanel]?.focus({ preventScroll: true }); };
  return <>
    <div className="visitor-map-tools" ref={toolsRef} aria-label="Map controls" hidden={!visible}>
      <div className="public-map-toolbar" role="group" aria-label="Map controls">
        <button type="button" className="cemetery-menu-trigger" ref={node => { triggers.current.cemetery = node; }}
          aria-expanded={openPanel === 'cemetery'} aria-controls={`${id}-cemetery`} aria-haspopup="dialog" onClick={() => toggle('cemetery')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="18" height="18" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
          <span>{cemetery === 'new' ? 'New Cemetery' : 'Old Cemetery'}</span>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
        </button>
        <button type="button" className="public-map-icon-button" aria-label="My location" title="My location" onClick={() => { setOpenPanel(null); onLocate?.(); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
        </button>
        <button type="button" className="public-map-icon-button" ref={node => { triggers.current.more = node; }} aria-label="More map options" title="More map options"
          aria-expanded={openPanel === 'more'} aria-controls={`${id}-more`} aria-haspopup="dialog" onClick={() => toggle('more')}>
          <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
        </button>
      </div>
      <div className="public-map-popover visitor-map-options" id={`${id}-cemetery`} ref={node => { panels.current.cemetery = node; }} role="dialog" aria-label="Explore a cemetery" hidden={openPanel !== 'cemetery'}>
        <p className="cemetery-selector-heading">Explore a cemetery</p>
        <div className="cemetery-preview-grid" role="group" aria-label="Choose a cemetery">
          {['old', 'new'].map(code => <button key={code} type="button" className="cemetery-preview-tile" aria-pressed={cemetery === code}
            onClick={() => { close(); onCemeteryChange(code); }}>
            <span className="cemetery-layout-thumbnail" aria-hidden="true"><CemeteryLayoutIllustration cemetery={code} compact /></span>
            <span className="cemetery-photo-caption">{code === 'old' ? 'Old Cemetery' : 'New Cemetery'}</span>
            <span className="cemetery-photo-selected" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.3"><path d="m3 8 3 3 7-7" /></svg></span>
          </button>)}
        </div>
      </div>
      <div className="public-map-popover public-map-more" id={`${id}-more`} ref={node => { panels.current.more = node; }} role="dialog" aria-label="More map options" hidden={openPanel !== 'more'}>
        <p className="cemetery-selector-heading">Map options</p>
        <button type="button" className="public-map-menu-row" onClick={() => { close(); onResetView?.(); }}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#ef4444" d="m12 2-4 10h8Z"/><path fill="#94a3b8" d="m12 22-4-10h8Z"/></svg>
          <span><strong>Reset map view</strong><small>Return to the cemetery overview</small></span>
        </button>
        {guide && cloneElement(guide, { onOpen: close })}
      </div>
    </div>
    <div className="visitor-basemap-dock" hidden={!visible}><div className="visitor-basemap-host" ref={basemapTargetRef} /></div>
  </>;
}
