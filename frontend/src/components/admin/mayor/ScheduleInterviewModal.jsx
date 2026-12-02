import { useEffect, useId, useRef, useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import { fetchAvailableAppointmentSlots } from '../../../api.js';
import { initialInterviewDraft, interviewDateWindow, interviewDateLabel, interviewTimeLabel, interviewDraftError } from '../../../utils/cmo/interviewScheduling.js';
import './ScheduleInterviewModal.css';

function ScheduleIcon({ name = 'calendar' }) {
  const paths = {
    calendar: 'M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 14h3m4 0h3M7 17h3',
    clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    pin: 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    message: 'M21 11a8 8 0 0 1-8 8H7l-5 3V11a9 9 0 0 1 18 0ZM7 8h9M7 12h6',
    check: 'm5 12 4 4L19 6', arrow: 'M5 12h14m-6-6 6 6-6 6', spark: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.calendar}/></svg>;
}

export default function ScheduleInterviewModal({ application, onClose, onSave }) {
  const id = useId(), { today, maximum } = interviewDateWindow();
  const [draft, setDraft] = useState(() => initialInterviewDraft(application));
  const [availability, setAvailability] = useState(null);
  const [loading, setLoading] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const pending = useRef(false), request = useRef(0);
  const rescheduling = Boolean(application.interview_info?.id && application.interview_info.status !== 'cancelled');
  useEffect(() => () => { request.current++; }, []);

  function update(key, value) {
    if (pending.current) return;
    setDraft(current => ({ ...current, [key]: value })); setError(''); setMessage('');
    if (key === 'date') { request.current++; setAvailability(null); setLoading(''); setDraft(current => ({ ...current, time: '' })); }
  }

  async function loadSlots(next = false) {
    if (pending.current) return;
    if (!next && (!draft.date || draft.date < today || draft.date > maximum)) { setError('Choose a date within the next seven days to view available times.'); return; }
    const version = ++request.current;
    setLoading(next ? 'next' : 'slots'); setError(''); setMessage('');
    try {
      const result = await fetchAvailableAppointmentSlots(application.id, next ? today : draft.date, next ? 8 : 1, { firstDayOnly: next });
      if (version !== request.current) return;
      if (!Array.isArray(result.slots)) throw new Error('Available times could not be loaded. Please try again.');
      const slots = result.slots.filter(slot => slot.date >= today && slot.date <= maximum);
      if (next) {
        const first = slots[0];
        if (!first) { setAvailability({ date: draft.date, slots: [] }); setMessage('No available slots were found in the next seven days.'); return; }
        setDraft(current => ({ ...current, date: first.date, time: first.time.slice(0, 5) }));
        setAvailability({ date: first.date, slots: slots.filter(slot => slot.date === first.date) });
        setMessage('Next available time selected. Review the details, then confirm to save.');
      } else setAvailability({ date: draft.date, slots });
    } catch (failure) { if (version === request.current) { setAvailability(null); setError(failure.message || 'Could not load available times.'); } }
    finally { if (version === request.current) setLoading(''); }
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current || loading) return;
    const validation = interviewDraftError(draft);
    if (validation) { setError(validation); return; }
    pending.current = true; request.current++; setSaving(true); setError('');
    try { await onSave({ ...draft, location: draft.location.trim(), duration_minutes: 5 }); }
    catch (failure) { setError(failure.message || 'The interview could not be saved. Please try again.'); }
    finally { pending.current = false; setSaving(false); }
  }

  const slots = availability?.date === draft.date ? availability.slots : [];
  const slotsShown = availability?.date === draft.date;
  return <Modal className="interview-schedule-overlay" title={<span className="ism-heading"><span className="ism-heading-icon"><ScheduleIcon/></span><span><small>APPLICATION APPOINTMENT</small><span>{rescheduling ? 'Reschedule Interview' : 'Schedule Interview'}</span></span></span>}
    onClose={onClose} busy={saving} showCloseButton={false}>
    <div className="ism-applicant"><div><span className="ism-overline">{application.application_id || `APPLICATION #${application.id}`}</span><h3>{application.applicant_name || 'Applicant name not recorded'}</h3><p>For {application.deceased_name || 'deceased name not recorded'}</p></div><span className="ism-duration"><ScheduleIcon name="clock"/>5-minute interview</span></div>
    <form onSubmit={submit} className="ism-form">
      <div className="ism-layout"><div className="ism-fields">
        <section className="ism-section"><div className="ism-section-heading"><span>01</span><div><h3>Date &amp; time</h3><p>All appointment times use Asia/Manila.</p></div></div>
          <div className="ism-date-time"><label htmlFor={`${id}-date`}>Interview date<input id={`${id}-date`} type="date" min={today} max={maximum} required value={draft.date} disabled={saving} onChange={event => update('date', event.target.value)}/></label><label htmlFor={`${id}-time`}>Interview time<input id={`${id}-time`} type="time" min="08:00" max="16:55" step="300" required value={draft.time} disabled={saving || Boolean(loading)} onChange={event => update('time', event.target.value)}/></label></div>
          <div className="ism-slot-actions"><button type="button" className="btn ism-slots-button" disabled={saving || Boolean(loading)} onClick={() => loadSlots()}><ScheduleIcon name="calendar"/>{loading === 'slots' ? 'Checking times…' : 'View available times'}</button><button type="button" className="btn ism-next-button" disabled={saving || Boolean(loading)} onClick={() => loadSlots(true)}><ScheduleIcon name="spark"/>{loading === 'next' ? 'Finding a time…' : 'Find next available'}</button></div>
          {loading && <p className="ism-help" role="status">Checking the office calendar…</p>}
          {slotsShown && !loading && <div className="ism-available"><div className="ism-available-heading"><strong>Available on {interviewDateLabel(draft.date)}</strong><span>{slots.length} slots</span></div>{slots.length ? <div className="ism-slots" role="group" aria-label="Available interview times">{slots.map(slot => <button type="button" key={`${slot.date}-${slot.time}`} aria-pressed={draft.time === slot.time.slice(0, 5)} disabled={saving} onClick={() => update('time', slot.time.slice(0, 5))}>{interviewTimeLabel(slot.time)}</button>)}</div> : <p className="ism-help">No available times for this date. Try a different date or Find next available.</p>}</div>}
          <p className="ism-help ism-hours"><ScheduleIcon name="clock"/><span>Office hours: 8:00 AM–5:00 PM<br/>Lunch break: 12:00 PM–1:00 PM. Availability is checked when saving.</span></p>
        </section>
        <section className="ism-section"><div className="ism-section-heading"><span>02</span><div><h3>Location &amp; instructions</h3><p>These details will be included in the appointment notice.</p></div></div>
          <label htmlFor={`${id}-location`}>Interview location<input id={`${id}-location`} type="text" maxLength={255} required value={draft.location} disabled={saving} onChange={event => update('location', event.target.value)} placeholder="Enter the interview location"/></label>
          <label htmlFor={`${id}-notes`}>Notes to applicant <span className="ism-optional">Optional</span><textarea id={`${id}-notes`} rows={3} maxLength={3000} value={draft.notes} disabled={saving} onChange={event => update('notes', event.target.value)} placeholder="For example: please bring original copies of your uploaded documents."/></label>
        </section>
      </div>
      <aside className="ism-summary" aria-label="Appointment summary"><div className="ism-summary-header"><ScheduleIcon name="calendar"/><span>APPOINTMENT SUMMARY</span></div><h3>{interviewDateLabel(draft.date)}</h3><div className="ism-summary-time">{interviewTimeLabel(draft.time)}</div><span className="ism-summary-timezone">Asia/Manila · 5 minutes</span><dl><div><dt><ScheduleIcon name="pin"/>Location</dt><dd>{draft.location.trim() || 'Enter a location'}</dd></div><div><dt><ScheduleIcon name="message"/>Applicant</dt><dd>{application.applicant_name || 'Not recorded'}</dd></div></dl><div className="ism-notice"><span><ScheduleIcon name="check"/></span><p>{rescheduling ? 'The applicant receives an updated appointment notice after you confirm.' : 'The applicant receives an appointment notice after you confirm.'}</p></div><p className="ism-summary-note">Selecting a time does not reserve it. The system checks availability again before saving.</p></aside>
      </div>
      {(error || message) && <p className={error ? 'ism-error' : 'ism-message'} role={error ? 'alert' : 'status'}>{error || message}</p>}
      <footer className="ism-footer"><p><ScheduleIcon name="message"/>{rescheduling ? 'Confirm to save and notify the applicant of this change.' : 'Review the appointment details before confirming.'}</p><div><button type="button" className="btn btn-ghost" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving || Boolean(loading)}>{saving ? 'Saving schedule…' : rescheduling ? 'Save Changes & Notify' : 'Set Schedule & Notify'}<ScheduleIcon name="arrow"/></button></div></footer>
    </form>
  </Modal>;
}
