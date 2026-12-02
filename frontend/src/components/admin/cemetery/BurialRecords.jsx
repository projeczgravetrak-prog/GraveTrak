import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { fetchBurialRecords, fetchBurialRecord, saveBurialConfirmation } from '../../../api.js';
import BurialSexDetails from './BurialSexDetails.jsx';
import './BurialRecords.css';

const labels = { pending: 'Needs verification', reserved: 'Awaiting burial', confirmed: 'Burial confirmed' };
const sexLabels = { M: 'Male', F: 'Female', O: 'Other' };
const todayManila = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dateLabel = value => value ? new Date(value.length === 10 ? `${value}T00:00:00+08:00` : value).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric' }) : 'Unknown';
const timestampLabel = value => value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Not yet recorded';

export function BurialRecordAction({ record, readOnly = true, onOpen }) {
  const isConfirmBurial = !readOnly && record.verification === 'reserved';
  return <button type="button" className={`btn ${isConfirmBurial ? 'btn-primary' : 'btn-ghost'}`} onClick={() => onOpen(record)}>{readOnly ? 'View details' : record.verification === 'reserved' ? 'Confirm burial' : record.verification === 'pending' ? 'Verify occupancy' : 'Review / correct date'}</button>;
}

function VerificationHistory({ history }) {
  return history?.length > 0 ? <details><summary>Verification history</summary><ul>{history.map((entry, index) => <li key={index}>{timestampLabel(entry.recorded_at)} · {entry.actor} · {entry.action === 'sex_details' ? 'Sex details updated' : entry.action}{entry.action === 'sex_details' && <p>Sex: {sexLabels[entry.previous?.deceased_gender] || 'Not recorded'} &rarr; {sexLabels[entry.result?.deceased_gender] || 'Not recorded'}</p>}<p>{entry.notes}</p></li>)}</ul></details> : <p className="br-help">No verification history recorded yet.</p>;
}

function automaticVerificationNote(historical, outcome, dateUnknown) {
  if (!historical) return 'Burial confirmed by cemetery staff.';
  if (outcome === 'reserved') return 'Assignment verified; burial has not yet taken place.';
  if (outcome === 'unknown') return 'Occupancy remains unverified; space remains unavailable.';
  return dateUnknown ? 'Occupancy verification recorded; actual burial date unknown.' : 'Occupancy verification recorded.';
}

export function BurialRecordDetails({ record, onClose }) {
  return <div className="br-record-details"><h2>Burial record details</h2><strong>{record.occupant}</strong><p>{record.location}</p>
    <p className="br-readonly">Read-only. Cemetery Staff confirm actual burials and update verification records.</p>
    <dl className="br-record-facts">{[
      ['Application', record.application_reference || 'Historical record — no application'],
      ['Record status', labels[record.verification] || record.verification],
      ['Sex', sexLabels[record.deceased_gender] || 'Not recorded'],
      ['Actual burial date', record.verification === 'confirmed' ? dateLabel(record.actual_burial_date) : 'Not yet confirmed'],
      ['Last verified by', record.verified_by_name || 'Not yet verified'],
      ['Verification recorded', timestampLabel(record.verified_at)],
    ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <section><h3>Remarks / verification source</h3><p className="br-record-notes">{record.notes || 'No remarks recorded.'}</p></section>
    <VerificationHistory history={record.history} />
    <footer><button type="button" className="btn btn-ghost" onClick={onClose}>Close</button></footer>
  </div>;
}

export default function BurialRecords({ onChanged, readOnly = true }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('reserved');
  const [cemetery, setCemetery] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const [outcome, setOutcome] = useState('buried');
  const [burialDate, setBurialDate] = useState('');
  const [dateUnknown, setDateUnknown] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingSex, setEditingSex] = useState(false);
  const [sexFilter, setSexFilter] = useState('all');
  const dialog = useRef(null);
  const mounted = useRef(true);
  async function refresh() {
    setLoading(true); setError('');
    try { const data = await fetchBurialRecords(); if (mounted.current) setRows(data); }
    catch (e) { if (mounted.current) setError(e.message); }
    finally { if (mounted.current) setLoading(false); }
  }
  useEffect(() => { mounted.current = true; refresh(); return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (selected) dialog.current?.showModal(); }, [selected]);
  const scoped = useMemo(() => cemetery === 'all' ? rows : rows.filter(row => row.cemetery === cemetery), [rows, cemetery]);
  const { missingSex, tabCounts } = useMemo(() => {
    const tabCounts = { reserved: 0, pending: 0, confirmed: 0 };
    let missingSex = 0;
    for (const row of scoped) {
      if (Object.hasOwn(tabCounts, row.verification)) tabCounts[row.verification]++;
      if (!sexLabels[row.deceased_gender]) missingSex++;
    }
    return { missingSex, tabCounts };
  }, [scoped]);
  const search = useDeferredValue(query).toLowerCase();
  const visible = useMemo(() => scoped.filter(row => row.verification === tab
    && (sexFilter === 'all' || !sexLabels[row.deceased_gender])
    && (!search || `${row.occupant} ${row.location} ${row.application_reference || ''}`.toLowerCase().includes(search))
  ), [scoped, tab, sexFilter, search]);
  const pages = Math.max(1, Math.ceil(visible.length / 10));
  const currentPage = Math.min(page, pages - 1);
  const historical = selected?.verification !== 'reserved';
  const correcting = selected?.verification === 'confirmed';
  const automaticNote = automaticVerificationNote(historical, outcome, dateUnknown);
  async function open(row, sexDetails = false) {
    setError(''); setMessage('');
    try {
      const detail = await fetchBurialRecord(row.id);
      if (!mounted.current) return;
      setOutcome('buried'); setBurialDate(detail.actual_burial_date || '');
      setDateUnknown(detail.verification === 'confirmed' && !detail.actual_burial_date);
      setNotes(''); setEditingSex(sexDetails); setSelected(detail);
    } catch (e) { setError(e.message); }
  }
  function close() { if (!saving) { dialog.current?.close(); setSelected(null); } }
  async function sexSaved() {
    dialog.current?.close(); setSelected(null);
    await refresh(); onChanged?.();
    setMessage('Sex details saved. Analytics will include this record under the verified sex.');
  }
  async function submit(event) {
    event.preventDefault(); if (readOnly || saving) return;
    setSaving(true); setError('');
    try {
      await saveBurialConfirmation(selected.id, {
        outcome, actual_burial_date: outcome === 'buried' && !dateUnknown ? burialDate || null : null,
        date_unknown: outcome === 'buried' && dateUnknown, notes, expected_updated_at: selected.updated_at,
      }, historical);
      const text = historical ? 'Verification saved. No applicant notification was sent.' : selected.application ? 'Burial confirmed. The applicant notification was recorded; email follows their delivery preferences.' : 'Burial confirmed for this historical occupant.';
      dialog.current?.close(); setSelected(null);
      await refresh(); onChanged?.(); setMessage(text);
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }
  return <section className="burial-records">
    <header className="br-header"><div><span className="br-eyebrow">CEMETERY OPERATIONS</span><h1>{readOnly ? 'Burial Records' : 'Burial confirmation'}</h1><p>{readOnly ? 'Review burial dates and Cemetery Staff verification history.' : 'Record actual interments and verify existing occupancy.'}</p></div><button className="btn btn-ghost" onClick={refresh} disabled={loading}>Refresh records</button></header>
    {readOnly && <p className="br-readonly">Read-only access. Cemetery Staff record and verify actual burials.</p>}
    {error && !selected && <p role="alert" className="br-error">{error}</p>}
    {message && <p role="status" className="br-success">{message}</p>}
    <div className="br-controls"><label>Cemetery<select value={cemetery} onChange={e => { setCemetery(e.target.value); setPage(0); }}><option value="all">All cemeteries</option><option value="old">Old Cemetery</option><option value="new">New Cemetery</option><option value="">Unspecified</option></select></label><label>Search records<input value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder="Name, application or location" /></label><label>Sex information<select value={sexFilter} onChange={e => { setSexFilter(e.target.value); setPage(0); }}><option value="all">All records</option><option value="missing">Needs sex details</option></select></label></div>
    {!loading && missingSex > 0 && <p className="br-quality" role="status">{missingSex} record{missingSex === 1 ? '' : 's'} in this cemetery view need sex details. {readOnly ? 'Cemetery Staff can complete these from verified records.' : 'Use Complete sex details after checking the cemetery register or death certificate.'}</p>}
    <div className="br-tabs" role="group" aria-label="Burial record status">{['reserved', 'pending', 'confirmed'].map(key => <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPage(0); }}>{labels[key]} <strong>{tabCounts[key]}</strong></button>)}</div>
    <p className="br-help">{tab === 'reserved' ? readOnly ? 'These spaces are held for their assigned occupants and await confirmation by Cemetery Staff after the actual burial.' : 'These spaces are held for their assigned occupants. Confirm only after the actual burial.' : tab === 'pending' ? 'Existing occupied slots remain unavailable while staff check the burial register or confirm the site record.' : 'Confirmed occupancy can have an unknown burial date. Only known actual dates contribute to monthly burial totals.'}</p>
    {loading ? <p role="status">Loading burial records…</p> : <><div className="br-table-wrap"><table><thead><tr><th>Occupant / application</th><th>Location</th><th>Burial date</th><th>Sex</th><th>Record status</th><th>Action</th></tr></thead><tbody>{visible.slice(currentPage * 10, currentPage * 10 + 10).map(row => <tr key={row.id}>
      <td><strong>{row.occupant}</strong><small>{row.application_reference || 'Historical record — no application'}</small></td><td>{row.location}</td><td>{row.verification === 'confirmed' ? dateLabel(row.actual_burial_date) : 'Not confirmed'}</td>
      <td>{sexLabels[row.deceased_gender] || <span className="br-missing-sex">Needs sex details</span>}</td>
      <td><span className={`br-badge br-${row.verification}`}>{labels[row.verification]}</span>{row.slot_status === 'maintenance' && <small>Under maintenance</small>}</td>
      <td><div className="br-record-actions"><BurialRecordAction record={row} readOnly={readOnly} onOpen={open} />{!readOnly && row.deceased_gender_source !== 'application' && <button type="button" className="btn btn-ghost" onClick={() => open(row, true)}>{row.deceased_gender ? 'Update sex details' : 'Complete sex details'}</button>}</div></td>
    </tr>)}</tbody></table></div>{!visible.length && <div className="br-empty">No {labels[tab].toLowerCase()} records match this view.</div>}<div className="br-pagination"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {pages}</span><button disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></>}
    <dialog ref={dialog} className="br-dialog" onCancel={event => { event.preventDefault(); close(); }}>
      {selected && (readOnly ? <BurialRecordDetails record={selected} onClose={close} /> : editingSex ? <BurialSexDetails key={selected.id} record={selected} onSaved={sexSaved} onCancel={close} onSavingChange={setSaving}/> : <form onSubmit={submit}><h2>{historical ? 'Verify existing occupancy' : 'Confirm actual burial'}</h2><strong>{selected.occupant}</strong><p>{selected.location}</p>
        {error && <p role="alert" className="br-error">{error} Close and refresh the records if another staff member changed this entry.</p>}
        {historical && selected.verification !== 'confirmed' && <label>Verification result<select value={outcome} onChange={e => setOutcome(e.target.value)}><option value="buried">Burial already took place</option><option value="reserved">Assigned only — burial has not taken place</option><option value="unknown">Unable to verify yet — keep unavailable</option></select></label>}
        {outcome === 'buried' && <><label>Actual burial date<input type="date" required={!dateUnknown} disabled={dateUnknown} value={burialDate} max={todayManila()} onChange={e => setBurialDate(e.target.value)} /></label>{historical && <label className="br-check"><input type="checkbox" checked={dateUnknown} onChange={e => setDateUnknown(e.target.checked)} />Burial is confirmed, but the actual date is unknown</label>}<p className="br-help">Use the actual interment date, even when entering the record later. The system records today's entry timestamp separately.</p></>}
        <label>{correcting ? 'Correction reason (required)' : historical ? 'Verification source / remarks (optional)' : 'Remarks (optional)'}<textarea required={correcting} maxLength={3000} rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder={correcting ? 'Explain the correction to this confirmed burial record.' : historical ? 'For example: checked the cemetery register or confirmed with staff.' : 'Additional burial details'} /></label>
        <p className="br-help">{correcting ? 'Enter a reason when updating a confirmed record. Previous remarks remain in the verification history.' : <>If left blank, the system records: &ldquo;{automaticNote}&rdquo;</>}</p>
        <p className="br-help">{historical ? 'Historical verification does not send an applicant email.' : selected.application ? 'Saving records one burial-completion notification for the applicant. Email delivery follows their account preferences.' : 'This historical occupant has no applicant account to notify.'}</p>
        <VerificationHistory history={selected.history} />
        <footer><button type="button" className="btn btn-ghost" disabled={saving} onClick={close}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving || selected.slot_status === 'maintenance'}>{saving ? 'Saving…' : historical ? 'Save verification' : 'Confirm burial'}</button></footer>
      </form>)}
    </dialog>
  </section>;
}
