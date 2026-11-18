import { useEffect, useState } from 'react';
import { fetchMaintenancePhoto, submitMaintenanceRequest, updateMaintenanceRequest } from '../../../api.js';
import './MaintenanceRequests.css';

export const activeMaintenance = report => !['closed', 'declined'].includes(report.status);
const location = item => `${item.cemetery_code === 'new' ? 'New' : 'Old'} Cemetery · ${item.section_name}${item.niche_id ? ` · Floor ${item.floor}, Column ${item.column}, Slot ${Number(item.slot_index || 1) === 2 ? 'B' : 'A'}` : ' · Entire section'}`;
const labels = { schedule: 'Set schedule', start: 'Start repair', complete: 'Submit for verification', close: 'Verify & close', reopen: 'Reopen request', request_information: 'Request information', reply: 'Send information', decline: 'Decline request' };
function actions(status, role) {
  if (role === 'staff') return status === 'for_verification' ? ['close', 'reopen'] : status === 'needs_information' ? ['reply'] : [];
  return ({ pending_review: ['schedule', 'request_information', 'decline'], scheduled: ['schedule', 'start', 'request_information', 'decline'], in_progress: ['complete'], needs_information: ['decline'] })[status] || [];
}

export function MaintenanceForm({ target, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const data = new FormData(event.currentTarget);
    data.set(target.niche_id ? 'niche_id' : 'section_id', target.niche_id || target.section_id);
    if (!data.get('photo')?.size) data.delete('photo');
    try { const report = await submitMaintenanceRequest(data); onSaved(report); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="modal-overlay open"><section className="modal maintenance-modal" role="dialog" aria-modal="true" aria-labelledby="maintenance-form-title">
    <header className="modal-header"><h2 id="maintenance-form-title">Report maintenance</h2><button type="button" className="modal-close" disabled={busy} onClick={onClose} aria-label="Close maintenance report">×</button></header>
    <form className="maintenance-form" onSubmit={submit}>
      <p className="maintenance-location">{location(target)}</p><p>Describe the issue for CPDO. Reporting does not change the niche's occupancy.</p>
      <label>Issue type<select name="issue_type" required><option value="structure">Cracks / structural damage</option><option value="cover">Damaged niche cover</option><option value="water_damage">Water damage</option><option value="drainage">Drainage</option><option value="walkway">Walkway / access</option><option value="other">Other</option></select></label>
      <label>Description<textarea name="description" required maxLength={5000} rows={4} placeholder="What needs repair and where is the damage?" /></label>
      <label>Urgency<select name="urgency"><option value="normal">Normal</option><option value="urgent">Urgent — needs prompt review</option></select></label>
      <label>Photo (optional, JPG or PNG, up to 3 MB)<input type="file" name="photo" accept="image/jpeg,image/png" /></label>
      {error && <p role="alert" className="maintenance-error">{error}</p>}
      <footer><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit to CPDO'}</button></footer>
    </form>
  </section></div>;
}

export function MaintenanceDetail({ report, role, onClose, onChanged }) {
  const [operation, setOperation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState('');
  const available = actions(report.status, role);
  useEffect(() => { setOperation(''); setError(''); }, [report.updated_at]);
  useEffect(() => {
    if (!report.has_photo) return;
    const controller = new AbortController(); let url;
    fetchMaintenancePhoto(report.id, controller.signal).then(blob => {
      if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setPhoto(url); }
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [report.id, report.has_photo]);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try { await updateMaintenanceRequest(report.id, { ...data, operation, expected_updated_at: report.updated_at }); await onChanged(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="modal-overlay open"><section className="modal maintenance-modal" role="dialog" aria-modal="true" aria-labelledby="maintenance-detail-title">
    <header className="modal-header"><h2 id="maintenance-detail-title">Maintenance #{report.id}</h2><button type="button" className="modal-close" disabled={busy} onClick={onClose} aria-label="Close maintenance details">×</button></header>
    <div className="maintenance-form">
      <span className={`maintenance-status ${report.status}`}>{report.status_label}</span><p className="maintenance-location">{location(report)}</p>
      <p><strong>{report.issue_type.replaceAll('_', ' ')} · {report.urgency}</strong></p><p className="maintenance-notes">{report.description}</p>
      <p>Reported by {report.reported_by_name} · {new Date(report.created_at).toLocaleString()}</p>
      {photo && <img className="maintenance-photo" src={photo} alt="Reported maintenance issue" />}
      {report.scheduled_date && <div className="maintenance-schedule"><strong>Scheduled: {report.scheduled_date}</strong><p>Assigned to: {report.assigned_team}</p></div>}
      <h3>Request history</h3><ol className="maintenance-history">{report.history.map((event, index) => <li key={index}><strong>{event.status.replaceAll('_', ' ')}</strong><p className="maintenance-notes">{event.notes}</p>{event.scheduled_date && <p>{event.scheduled_date} · {event.assigned_team}</p>}<small>{event.actor} · {new Date(event.at).toLocaleString()}</small></li>)}</ol>
      {available.length > 0 && <form onSubmit={submit}>
        <label>Next action<select value={operation} onChange={event => setOperation(event.target.value)} required><option value="">Choose an action</option>{available.map(action => <option key={action} value={action}>{labels[action]}</option>)}</select></label>
        {operation === 'schedule' && <><label>Repair date<input type="date" name="scheduled_date" required defaultValue={report.scheduled_date || ''} /></label><label>Assigned team / person<input name="assigned_team" maxLength={160} required defaultValue={report.assigned_team} /></label></>}
        {operation && <><label>Notes<textarea name="notes" rows={3} maxLength={5000} required={!['schedule', 'start'].includes(operation)} placeholder="Repair details, verification findings, or reason" /></label><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : labels[operation]}</button></>}
      </form>}
      {error && <p role="alert" className="maintenance-error">{error}</p>}
    </div>
  </section></div>;
}

export default function MaintenanceRequests({ data, onOpen }) {
  const [filter, setFilter] = useState('active');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const rows = data.rows.filter(row => (filter === 'all' || (filter === 'active' ? activeMaintenance(row) : row.status === filter)) && `${row.id} ${location(row)} ${row.description}`.toLowerCase().includes(query.toLowerCase()));
  const pages = Math.max(1, Math.ceil(rows.length / 10)), current = Math.min(page, pages);
  return <section className="maintenance-page"><div className="page-hdr"><div><div className="page-title">Maintenance requests</div><p className="page-sub">Review reported issues, coordinate repairs, and track verification.</p></div><button className="btn btn-ghost" onClick={() => data.refresh()}>Refresh</button></div>
    {data.updates.length > 0 && <div className="maintenance-updates"><h3>New updates</h3>{data.updates.map(notice => <button type="button" className="maintenance-card" key={notice.id} onClick={() => { const report = data.rows.find(item => item.id === notice.report_id); if (report) onOpen(report); }}><span><strong>{notice.title}</strong><span>{notice.message}</span></span><span aria-hidden="true">→</span></button>)}</div>}
    <div className="maintenance-filters"><input type="search" aria-label="Search maintenance requests" placeholder="Search location, issue, or request number" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} /><select aria-label="Request status" value={filter} onChange={e => { setFilter(e.target.value); setPage(1); }}>{['active', 'all', 'pending_review', 'needs_information', 'scheduled', 'in_progress', 'for_verification', 'closed', 'declined'].map(status => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></div>
    {data.error && <p role="alert" className="maintenance-error">{data.error}</p>}
    {data.loading ? <p role="status">Loading requests…</p> : !rows.length ? <p className="maintenance-empty">No maintenance requests match this view.</p> : rows.slice((current - 1) * 10, current * 10).map(row => <button className="maintenance-card" key={row.id} onClick={() => onOpen(row)}><span><small>REQUEST #{row.id} · {row.urgency.toUpperCase()}</small><strong>{location(row)}</strong><span>{row.issue_type.replaceAll('_', ' ')}{row.scheduled_date ? ` · Scheduled ${row.scheduled_date}` : ''}</span></span><span className={`maintenance-status ${row.status}`}>{row.status_label}</span><span aria-hidden="true">→</span></button>)}
    <footer><span>{rows.length} requests · Page {current} of {pages}</span><button className="btn btn-ghost" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button><button className="btn btn-ghost" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button></footer>
  </section>;
}
