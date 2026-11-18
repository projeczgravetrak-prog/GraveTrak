import { useEffect, useId, useMemo, useRef } from 'react';
import { publicStackFloors } from '../utils/user/publicStackFloors.js';
import { inventoryStatusLabel as statusText } from '../utils/shared/inventory/inventoryStatus.js';
import './PublicPlotStack.css';

export default function PublicPlotStack({ grave, slots, onSelectFloor, onClose, onDirections, onSaveGrave, isGraveSaved = () => false, saveBusy }) {
  const inventory = useMemo(() => publicStackFloors(grave, slots), [grave, slots]);
  const deceasedCount = inventory.floors.reduce((count, group) => count + group.records.filter(record => record.status === 'occupied').length, 0);
  const id = useId(), bodyRef = useRef(null);
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [inventory.key]);
  return <section className="grave-panel show gp-stack-panel" aria-labelledby={id}>
    <header className="gp-header"><div><div className="gp-id">{grave.id || grave.grave_id}</div><h2 className="gp-name" id={id}>Multi-level Plot <span>({inventory.floors.length} Floor{inventory.floors.length === 1 ? '' : 's'})</span></h2></div><button type="button" className="gp-close" aria-label="Close location details" onClick={onClose}>×</button></header>
    <div className="gp-body gp-stack-body" ref={bodyRef} tabIndex={0} role="region" aria-label="All floors and deceased in this plot">
      <p className="gp-stack-summary"><strong>{deceasedCount ? `${deceasedCount} deceased` : 'No deceased recorded'}</strong><span>All floors shown</span></p>
      {inventory.floors.map(group => <section className="gp-stack-floor" key={group.floor} aria-label={`Floor ${group.floor}`}>
      {!group.records.length && <div className="gp-stack-missing"><h3>Floor {group.floor}</h3><p>No niche record is linked to this floor yet.</p></div>}
      {group.records.map(record => {
        const floor = group.floor;
        const letter = Number(record.slot_index || 1) === 2 ? 'B' : 'A';
        const showSlot = group.records.length > 1 || Number(record.slot_index || 1) > 1;
        const target = { ...record, cemeteryMap: inventory.cemetery, floor, section: record.section || inventory.section, col: inventory.column, latlng: record.latlng || grave.latlng,
          location: `${record.section || inventory.section}, Floor ${floor}, Column ${inventory.column}${showSlot ? `, Slot ${letter}` : ''}`, isPlotStack: false };
        const occupied = record.status === 'occupied', saved = Boolean(onSaveGrave && isGraveSaved(target));
        const dates = String(record.name || '').match(/^(.*?)\s+\(([^()]*\d[^()]*)\)$/);
        const name = dates ? dates[1] : record.name || 'Name not recorded';
        const displayDates = record.dates || dates?.[2];
        const location = `Floor ${floor}${showSlot ? `, Slot ${letter}` : ''}`;
        const clickable = Boolean(occupied && onSelectFloor && record.name);
        const RecordContent = clickable ? 'button' : 'div';
        return <article className="gp-stack-record" key={record.id}>
          <RecordContent className={`gp-stack-record-main${clickable ? ' gp-stack-view' : ''}`} {...(clickable ? { type: 'button', onClick: () => onSelectFloor(target), 'aria-label': `View details for ${name}, ${location}`, title: 'View details' } : {})}>
            <span className="gp-stack-record-heading"><span>{location}</span>{!occupied && <span className={`gp-stack-status ${record.status}`}>{statusText(record.status)}</span>}</span>
            {occupied ? <span className="gp-stack-occupant"><strong>{name}</strong>{displayDates && <span>{displayDates}</span>}</span> : <span className="gp-stack-description">{record.status === 'available' ? 'No occupant assigned.' : record.status === 'maintenance' ? 'This niche is under maintenance.' : 'This niche is unavailable.'}</span>}
            {clickable && <svg className="gp-stack-detail-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" width="16" height="16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>}
          </RecordContent>
          {occupied && onSaveGrave && (saved ? <span className="gp-stack-saved" role="status" aria-label={`${name} is saved to My Loved Ones`} title="Saved to My Loved Ones"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg></span> : <button type="button" className="gp-stack-save" disabled={saveBusy} aria-busy={saveBusy} onClick={() => onSaveGrave(target)} aria-label={`Save ${name}, ${location} to My Loved Ones`} title={saveBusy ? 'Saving to My Loved Ones' : 'Save to My Loved Ones'}><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg></button>)}
        </article>;
      })}
      </section>)}
    </div>
    <footer className="gp-footer"><div className="gp-actions gp-actions-stack"><button type="button" className="btn btn-primary btn-sm gp-directions" onClick={onDirections}><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M21.71 11.29l-9-9a.996.996 0 0 0-1.41 0l-9 9a.996.996 0 0 0 0 1.41l9 9c.39.39 1.02.39 1.41 0l9-9a.996.996 0 0 0 0-1.41zM14 14.5V12h-4v3H8v-4c0-.55.45-1 1-1h5V7.5l3.5 3.5-3.5 3.5z"/></svg>Directions</button></div></footer>
  </section>;
}
