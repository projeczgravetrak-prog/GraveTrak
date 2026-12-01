import { useEffect, useId, useRef, useState } from 'react';
import { interviewDateLabel, interviewTimeLabel } from '../../../utils/cmo/interviewScheduling.js';
import './ApplicationsWorkspace.css';

export function ApplicationIcon({ name = 'document', ...props }) {
  const paths = {
    document: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M8 13h8M8 17h5',
    calendar: 'M8 3v4m8-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M8 14h3m3 0h2M8 17h3',
    pin: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    check: 'm5 12 4 4L19 6', transfer: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
    closed: 'M9 9l6 6m0-6-6 6M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    search: 'm21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    arrow: 'M5 12h14m-6-6 6 6-6 6', chevron: 'm6 9 6 6 6-6',
    clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name] || paths.document}/></svg>;
}

const stages = [
  { key: 'pending', number: '01', icon: 'document', label: 'Pending', caption: 'Document review', title: 'Awaiting review', description: 'Check the uploaded requirements and help applicants move forward.' },
  { key: 'approved', number: '02', icon: 'calendar', label: 'For scheduling', caption: 'Interview appointments', title: 'Ready for scheduling', description: 'Set an interview for applications with complete documents.' },
  { key: 'scheduled', number: '03', icon: 'pin', label: 'Interview / Assignment', caption: 'Interview and resting place', title: 'Interviews & plot assignment', description: 'Manage appointments and assign a resting place in the cemetery.' },
  { key: 'completed', number: '04', icon: 'check', label: 'Finalized', caption: 'Approval and burial status', title: 'Finalized applications', description: 'Review approved applications with an assigned space and track burial confirmation.' },
  { key: 'transfer', icon: 'transfer', label: 'Transfer plots', caption: 'Location change requests', title: 'Plot transfer requests', description: 'Review the requested location and reply to the applicant.' },
  { key: 'cancelled', icon: 'closed', label: 'Cancelled / Rejected', caption: 'Closed applications', title: 'Cancelled & rejected', description: 'Review the reason before moving closed records to the archive.' },
];

export default function ApplicationsWorkspace({ stage, page = 1, counts, totalActive, totalFinalized, search, filters, onSearch, onFilters, onStage, loading, error, onRetry, children }) {
  const id = useId();
  const controls = useRef(null);
  const previousView = useRef({ stage, page });
  const [datesOpen, setDatesOpen] = useState(() => Boolean(filters.from || filters.to));
  const current = stages.find(item => item.key === stage) || stages[0];
  const dateFilter = Boolean(filters.from || filters.to);
  const filtered = Boolean(search.trim() || dateFilter);
  const showDates = datesOpen;
  function scrollToFilters(focus = false) {
    const target = controls.current;
    const pane = target?.closest('.applications-content');
    if (!pane) return;
    pane.scrollTo({ top: Math.max(0, pane.scrollTop + target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 12), behavior: 'auto' });
    if (focus) target.querySelector('input[type="search"]')?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (previousView.current.stage !== stage || previousView.current.page !== page) scrollToFilters();
    previousView.current = { stage, page };
  }, [stage, page]);
  return <div className="aw-workspace">
    <header className="aw-hero">
      <div className="aw-hero-copy"><div className="aw-eyebrow"><span className="aw-brand-mark"><ApplicationIcon name="pin"/></span>GRAVETRAK <span>/</span> MAYOR'S OFFICE</div><h1>Applications<span>.</span></h1><p>A clear next step for every application.<br/>Review documents, arrange interviews, and assign a resting place.</p></div>
      <div className="aw-overview" aria-label="Office application totals"><span className="aw-overview-label">OFFICE OVERVIEW</span><div><div><strong>{loading || error ? '\u2014' : totalActive}</strong><span>Active applications</span></div><div><strong>{loading || error ? '\u2014' : totalFinalized}</strong><span>Finalized applications</span></div></div><p>All current applications, before filters</p></div>
    </header>
    <div className="aw-body">
      <aside className="aw-rail"><div className="aw-rail-title">APPLICATION WORKFLOW</div><nav aria-label="Application stages">{stages.map((item, index) => <div key={item.key} className={index === 4 ? 'aw-secondary-start' : ''}>
        <button type="button" className={`aw-stage ${stage === item.key ? 'is-active' : ''}`} aria-current={stage === item.key ? 'page' : undefined} onClick={() => onStage(item.key)}><span className="aw-stage-icon"><ApplicationIcon name={item.icon}/></span><span className="aw-stage-text"><strong>{item.label}</strong><small>{item.caption}</small></span><span className="aw-stage-count">{loading || error ? '\u2014' : counts[item.key] || 0}</span></button>
      </div>)}</nav><p className="aw-rail-note"><ApplicationIcon name="document"/><span>{filtered ? 'Stage counts follow your search and date filters.' : 'Follow an application from document review to final approval.'}</span></p></aside>
      <section className="aw-main" aria-label={current.title}>
        <div className="aw-toolbar" ref={controls}><label className="aw-search"><ApplicationIcon name="search"/><span className="aw-sr-only">Find an application</span><input type="search" value={search} onChange={event => onSearch(event.target.value)} placeholder="Search applicant, deceased, or application ID"/></label><div className="aw-filter-actions"><button type="button" className={`aw-date-toggle ${dateFilter ? 'has-filter' : ''}`} aria-expanded={showDates} aria-controls={`${id}-dates`} onClick={() => setDatesOpen(value => !value)}><ApplicationIcon name="calendar"/>{dateFilter ? 'Edit dates' : 'Date range'}<ApplicationIcon name="chevron"/></button><label className="aw-sort"><span className="aw-sr-only">Sort by submission</span><select value={filters.order} onChange={event => onFilters({ order: event.target.value })}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div></div>
        {showDates && <div className="aw-date-filters" id={`${id}-dates`}><label>Submitted from<input type="date" value={filters.from} max={filters.to || undefined} onChange={event => onFilters({ from: event.target.value })}/></label><span className="aw-date-to">to</span><label>Submitted to<input type="date" value={filters.to} min={filters.from || undefined} onChange={event => onFilters({ to: event.target.value })}/></label><button type="button" className="aw-clear" onClick={() => { onFilters({ from: '', to: '' }); setDatesOpen(false); }}>Clear dates</button>{filters.from && filters.to && filters.from > filters.to && <p role="alert">The start date must be on or before the end date.</p>}</div>}
        {filtered && <div className="aw-filter-summary" role="status"><span>{search.trim() ? `Search: \u201c${search.trim()}\u201d` : 'Date filter applied'}{dateFilter && search.trim() ? ' \u00b7 Date filter applied' : ''}</span><button type="button" onClick={() => { onSearch(''); onFilters({ from: '', to: '' }); setDatesOpen(false); }}>Clear filters</button></div>}
        <div className="aw-list-heading"><div><span className="aw-section-label">{current.number ? `STEP ${current.number}` : 'OTHER REQUESTS'} <span>/</span> {current.caption}</span><h2>{current.title} <span className="aw-result-count">{loading || error ? '\u2014' : counts[stage] || 0}</span></h2><p>{current.description}</p></div><div className="aw-list-actions"><span className="aw-view-label"><span/>{filtered ? 'Filtered view' : 'All records'}</span><label className="aw-stage-switcher"><span className="aw-sr-only">Application workflow stage</span><select value={stage} onChange={event => onStage(event.target.value)}>{stages.map(item => <option key={item.key} value={item.key}>{item.label} ({loading || error ? '\u2014' : counts[item.key] || 0})</option>)}</select></label><button type="button" className="aw-return-filters" aria-label="Show application search and filters" onClick={() => scrollToFilters(true)}><ApplicationIcon name="search"/>Search &amp; filters</button></div></div>
        {loading ? <div className="aw-loading" role="status"><span/><div><strong>Loading applications</strong><p>Getting the latest records from your office.</p></div></div> : error ? <div className="aw-load-error" role="alert"><ApplicationIcon name="closed"/><div><strong>Applications could not be loaded</strong><p>{error}</p><button type="button" className="btn btn-ghost" onClick={onRetry}>Try again</button></div></div> : <div className="aw-list" data-stage={stage}>{children}</div>}
      </section>
    </div>
  </div>;
}

function Field({ label, children }) { return <div className="aw-field"><dt>{label}</dt><dd>{children}</dd></div>; }

export function ApplicationCard({ application, stage, selected, onSelect, dateLabel, elapsedLabel, waiting, reason, footer, children }) {
  const app = application;
  const name = app.applicant_name || 'Applicant';
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const gender = ({ M: 'Male', F: 'Female', O: 'Other' })[app.deceased_gender] || '\u2014';
  const age = app.deceased_age === '' ? '\u2014' : app.deceased_age ?? '\u2014';
  const finalized = stage === 'completed';
  const buried = app.status === 'completed';
  const status = finalized
    ? (buried ? 'Burial confirmed' : 'Approved & assigned')
    : app.status_display || ({ pending: 'For review', approved: 'Ready for scheduling', scheduled: 'Interview scheduled', cancelled: 'Closed' })[stage];
  return <article className="aw-card" data-selected={Boolean(selected)} data-stage={stage}>
    <header className="aw-card-header">{onSelect && <input type="checkbox" aria-label={`Select application ${app.application_id || app.id}`} checked={Boolean(selected)} onChange={onSelect}/>}
      <div className="aw-avatar" aria-hidden="true">{initials}</div><div className="aw-identity"><span>{app.application_id || `APPLICATION #${app.id}`}</span><h3>{name}</h3></div><span className="aw-status"><i/>{status}</span>
    </header>
    {app.applicant_address && <p className="aw-address"><ApplicationIcon name="pin"/>{app.applicant_address}</p>}
    <dl className="aw-card-details"><Field label="Deceased">{app.deceased_name || '\u2014'}</Field><Field label="Age / Sex">{age} / {gender}</Field><Field label="Submitted">{dateLabel(app.submitted_at || app.created_at)}</Field></dl>
    {finalized && <dl className="aw-milestones">
      <Field label="Approved">
        {app.approved_at ? dateLabel(app.approved_at) : 'Approval time not recorded'}
        {app.approved_at && <small>After {elapsedLabel(app.submitted_at || app.created_at, app.approved_at)}</small>}
      </Field>
      {buried ? (
        <Field label="Burial confirmation recorded">
          {app.completed_at ? dateLabel(app.completed_at) : 'Recording time unavailable'}
          {app.completed_at && <small>After {elapsedLabel(app.submitted_at || app.created_at, app.completed_at)}</small>}
        </Field>
      ) : (
        <Field label="Burial status">Awaiting confirmation by Cemetery Staff</Field>
      )}
    </dl>}
    {reason && <div className="aw-reason"><strong>Reason for closure</strong><p>{reason}</p></div>}
    {children}
    {(footer || waiting) && <footer className="aw-card-footer">{waiting ? <span className="aw-waiting"><ApplicationIcon name="clock"/>{waiting}</span> : <span className="aw-next-step">{({ approved: 'Next step: interview appointment', completed: 'Keep this record or move it to Archive.' })[stage]}</span>}<div className="aw-card-actions">{footer}</div></footer>}
  </article>;
}

export function ApplicationAppointment({ application: app }) {
  const day = app.interview_date || app.interview_info?.scheduled_date;
  const time = app.interview_time || app.interview_info?.scheduled_time;
  const location = app.interview_location || app.interview_info?.location;
  return <div className="aw-appointment"><span className="aw-appointment-icon"><ApplicationIcon name="calendar"/></span><div><span>INTERVIEW APPOINTMENT</span><strong>{day ? `${interviewDateLabel(day)} \u00b7 ${time ? interviewTimeLabel(time) : 'Time pending'}` : 'Date pending'}</strong>{location && <small>{location}</small>}</div><span className="aw-appointment-duration">5 min</span></div>;
}

export function ApplicationTransferCard({ request, footer }) {
  return <article className="aw-card" data-stage="transfer"><header className="aw-card-header"><div className="aw-avatar"><ApplicationIcon name="transfer"/></div><div className="aw-identity"><span>{request.appId || `SRQ-${String(request.id).slice(-6)}`}</span><h3>{request.user || 'Applicant'}</h3></div><span className="aw-status"><i/>{request.resolved ? request.status : 'Pending review'}</span></header><dl className="aw-card-details"><Field label="Deceased">{request.deceased || '\u2014'}</Field><Field label="Request type">Plot transfer</Field><Field label="Submitted">{request.date}</Field></dl><div className="aw-transfer-details">{request.currentLocation && <p><strong>Current location</strong>{request.currentLocation}</p>}<p>{(request.message || '').replace(/TRANSFER PLOT REQUEST\n/, '')}</p></div><footer className="aw-card-footer"><span className="aw-next-step">{request.resolved ? 'This request has been closed.' : 'Review the request before responding.'}</span><div className="aw-card-actions">{footer}</div></footer></article>;
}

export function ApplicationSelectionBar({ records, selected, onChange, children }) {
  const allSelected = records.length > 0 && records.every(record => selected.includes(record.id));
  const someSelected = records.some(record => selected.includes(record.id));
  return <div className="aw-selection"><label><input type="checkbox" checked={allSelected} ref={node => { if (node) node.indeterminate = someSelected && !allSelected; }} onChange={event => onChange(event.target.checked ? records.map(record => record.id) : [])}/>Select this page <span>({records.length})</span></label><div>{children || <span>Select records for bulk actions</span>}</div></div>;
}

export function ApplicationEmptyState({ filtered, stage, onClear, closedTransfers }) {
  const item = stages.find(value => value.key === stage) || stages[0];
  return <div className="aw-empty"><span><ApplicationIcon name={filtered ? 'search' : item.icon}/></span><h3>{filtered ? 'No matching records' : ({ pending: 'No applications awaiting review', approved: 'No applications awaiting scheduling', scheduled: 'No interviews awaiting assignment', completed: 'No finalized applications yet', cancelled: 'No cancelled or rejected applications', transfer: closedTransfers ? 'No closed transfer requests' : 'No open transfer requests' })[stage]}</h3><p>{filtered ? 'Try a different name, application ID, or date range.' : 'Applications will appear here when they reach this stage.'}</p>{filtered && <button type="button" className="btn btn-ghost" onClick={onClear}>Clear filters</button>}</div>;
}
