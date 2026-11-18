import { useEffect, useRef } from 'react';
import { staffMapRecords } from '../../../utils/cemetery-staff/staffMapDetails.js';
import { inventoryStatusLabel } from '../../../utils/shared/inventory/inventoryStatus.js';
import { memorialLabel } from './ApartmentNicheWall.jsx';
import './StaffMapDetails.css';

export default function StaffMapDetails({ target, slots, plots, graves, onClose, onManage, loading = false, error = '', onRetry }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [target]);
  useEffect(() => {
    const close = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [onClose]);
  const records = staffMapRecords(target, slots, plots, graves);
  const isNiche = target.kind === 'column' || target.kind === 'niche';
  return <section className="staff-map-details" aria-labelledby="staff-map-detail-title" onWheel={event => event.stopPropagation()}>
    <header>
      <div><span className="staff-map-details-eyebrow">{isNiche ? 'Apartment niches' : 'Grave details'}</span>
        <h2 id="staff-map-detail-title" ref={heading} tabIndex={-1}>{isNiche ? `${target.section} · Column ${target.col}` : target.plotId || records[0]?.grave_id || 'Grave record'}</h2>
        <p>{target.kind === 'grave' ? records[0]?.location || 'Location not recorded' : `${target.cemeteryMap === 'new' ? 'New' : 'Old'} Cemetery`}</p>
      </div>
      <button type="button" className="staff-map-details-close" onClick={onClose} aria-label="Close grave details">×</button>
    </header>
    <div className="staff-map-details-body">
      {isNiche && <p className="staff-map-details-hint">Occupants by floor. Select a record to manage its details.</p>}
      {isNiche && error ? <div role="alert" className="staff-map-details-empty"><p>{error}</p>{onRetry && <button type="button" className="btn btn-ghost" onClick={onRetry}>Retry niche records</button>}</div>
        : isNiche && loading ? <p role="status" className="staff-map-details-empty">Loading niche records…</p>
        : !records.length && <p className="staff-map-details-empty">No saved record is linked to this map position yet.</p>}
      {records.map(record => <article className="staff-map-detail-record" key={record.id}>
        <div className="staff-map-detail-label"><strong>{isNiche && record.floor != null ? `Floor ${record.floor} / Slot ${Number(record.slot_index || 1) === 2 ? 'B' : 'A'}` : record.section_name || record.location || target.section || 'Plot'}</strong>
          <span className={`staff-map-detail-status ${record.status}`} title={inventoryStatusLabel(record.status)}>{record.status ? inventoryStatusLabel(record.status) : 'Unrecorded'}</span>
        </div>
        {record.occupant ? <div className="staff-map-detail-occupant">
          <strong>{record.occupant.name}</strong>
          <p>Born: {record.occupant.date_of_birth || 'Not recorded'}</p>
          <p>Died: {record.occupant.date_of_death || 'Not recorded'}</p>
          <p>Burial: {record.occupant.burial_date || 'Not recorded'}</p>
        </div> : record.name ? <div className="staff-map-detail-occupant">
          <strong>{memorialLabel(record).name}</strong>
          <p>{record.dates || (memorialLabel(record).deathDate ? `Died ${memorialLabel(record).deathDate}` : 'Dates not recorded')}</p>
        </div> : <p className="staff-map-details-hint">{record.status === 'available' ? 'No occupant assigned.' : 'Occupant details are not recorded here.'}</p>}
        {record.location_description && <p className="staff-map-details-hint">{record.location_description}</p>}
        {record.notes && <p className="staff-map-details-hint">{record.notes}</p>}
        {isNiche && record.floor != null && <button type="button" className="btn btn-ghost staff-map-record-button" onClick={() => onManage(record)}>View niche record <span aria-hidden="true">→</span></button>}
      </article>)}
    </div>
  </section>;
}
