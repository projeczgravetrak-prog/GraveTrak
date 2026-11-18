import { useState, useEffect } from 'react';
import PublicPlotStack from './PublicPlotStack.jsx';
import { inventoryStatusLabel } from '../utils/shared/inventory/inventoryStatus.js';

export default function GravePanel({ grave, onClose, mapRef, onApply, graveData = [], columbariumSlots = [], onNavigateRoute, isNavigating = false, closeOnNavigate = false, onSaveGrave, isGraveSaved = () => false, saveBusy = false, onSelectFloor, onBackToFloors }) {
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 768 : false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!grave) return null;

  const cemeteryMapContext = grave.cemeteryMap || grave.cemetery_map || 'old';

  const displayStatus = grave.status || 'available';
  const nameWithDates = String(grave.name || '').match(/^(.*?)\s+\(([^()]*\d[^()]*)\)$/);
  const displayName = nameWithDates ? nameWithDates[1] : grave.name;
  const displayDates = grave.dates || nameWithDates?.[2];
  const displayLocation = grave.location || [grave.section, grave.floor && `Floor ${grave.floor}`, (grave.col || grave.column) && `Column ${grave.col || grave.column}`].filter(Boolean).join(', ');
  const isNiche = Boolean(grave.floor);
  const saved = Boolean(onSaveGrave && isGraveSaved(grave));

  const statusBadge = {
    available: 'badge-green',
    occupied: 'badge-red',
    reserved: 'badge-red',
  };

  const mobileCenterStyles = {};
  const handleDirections = () => {
    if (onNavigateRoute) onNavigateRoute(grave);
    if (closeOnNavigate) onClose?.();
  };

  if (grave.isPlotStack) {
    return <PublicPlotStack grave={grave} slots={columbariumSlots}
      onSelectFloor={onSelectFloor} onClose={onClose} onDirections={handleDirections}
      onSaveGrave={onSaveGrave} isGraveSaved={isGraveSaved} saveBusy={saveBusy} />;
  }

  return (
    <div className={`grave-panel ${grave ? 'show' : ''}${isNiche ? ' gp-niche-panel' : ''}`} style={isMobile ? { width: '90%', maxWidth: '350px', zIndex: 99999, ...mobileCenterStyles } : {}}>
      <div className={`gp-header${onBackToFloors ? ' gp-header-with-back' : ''}`}>
        {onBackToFloors && <button type="button" className="btn btn-ghost btn-sm gp-back-floors" onClick={onBackToFloors}><span aria-hidden="true">←</span> Back to floors</button>}
        <div className="gp-heading">
          <div className="gp-id">{grave.floor ? 'Niche' : 'Grave'} details{(grave.grave_id || grave.id) ? ` · ${grave.grave_id || grave.id}` : ''}</div>
          <div className="gp-name">{displayName}</div>
        </div>
        <button className="gp-close" aria-label="Close location details" onClick={onClose}>✕</button>
      </div>
      <div className="gp-body">
        <div className="gp-row">
          <span className="gp-label">Status</span>
          <span className="gp-val"><span className={`badge ${statusBadge[displayStatus]}`}>{inventoryStatusLabel(displayStatus)}</span></span>
        </div>
        {displayDates && <div className="gp-row">
          <span className="gp-label">Dates</span>
          <span className="gp-val">{displayDates}</span>
        </div>}
        <div className="gp-row">
          <span className="gp-label">Location</span>
          <span className="gp-val">{displayLocation || 'Location details unavailable'}</span>
        </div>
        <div className="gp-row">
          <span className="gp-label">Cemetery</span>
          <span className="gp-val">{cemeteryMapContext === 'new' ? 'New Cemetery' : 'Old Cemetery'}</span>
        </div>
      </div>
      <div className="gp-footer">
        <div className={`gp-actions${isNiche && onSaveGrave && !saved ? ' gp-niche-actions' : ''}`}>
          <button className="btn btn-primary btn-sm gp-directions" onClick={handleDirections}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M21.71 11.29l-9-9a.996.996 0 0 0-1.41 0l-9 9a.996.996 0 0 0 0 1.41l9 9c.39.39 1.02.39 1.41 0l9-9a.996.996 0 0 0 0-1.41zM14 14.5V12h-4v3H8v-4c0-.55.45-1 1-1h5V7.5l3.5 3.5-3.5 3.5z"/></svg>
            Directions
          </button>
          {onSaveGrave && !(isNiche && saved) && <button type="button" className="btn btn-ghost btn-sm gp-save" disabled={saveBusy || saved} onClick={() => onSaveGrave(grave)} aria-label={saved ? 'Saved to My Loved Ones' : 'Save to My Loved Ones'} title="My Loved Ones">
            {isNiche && <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>}
            {saved ? 'Saved to My Loved Ones' : isNiche ? (saveBusy ? 'Saving…' : 'Save') : 'Save to My Loved Ones'}
          </button>}
          <button className="btn btn-ghost btn-sm gp-close-action" onClick={onClose}>Close</button>
        </div>
        {isNiche && saved && <div className="gp-saved-status" role="status"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>Saved to My Loved Ones</div>}
      </div>
    </div>
  );
}
