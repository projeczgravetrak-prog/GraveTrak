import { useMemo, useState } from 'react';
import { restoredRecordTab } from '../../../utils/cmo/mayorArchive.js';
import './MayorApplicationArchive.css';

const date = value => value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';
export default function MayorApplicationArchive({ data, legacyRows = [], onRestored }) {
  const [query, setQuery] = useState(''), [kind, setKind] = useState('all'), [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const rows = useMemo(() => data.rows.filter(row => (kind === 'all' || row.kind === kind)
    && `${row.record.reference} ${row.record.applicant} ${row.record.deceased}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => new Date(b.archived_at)-new Date(a.archived_at) || b.id-a.id), [data.rows, query, kind]);
  const pages = Math.max(1, Math.ceil(rows.length / 10)), current = Math.min(page, pages);
  const restore = async row => {
    setError('');
    try { await data.restore(row.id); onRestored?.(`Record restored to ${restoredRecordTab(row)}.`); }
    catch (err) { setError(err.message); }
  };
  return <section className="mayor-record-archive" aria-label="Archived applications and transfer requests">
    <header><div><h2>Archived applications &amp; transfers</h2><p>Completed or closed records only. Restoring a record keeps its original status and history.</p></div><button type="button" className="btn btn-ghost btn-sm" disabled={data.loading || data.busy} onClick={data.refresh}>Refresh archive</button></header>
    <div className="mayor-archive-filters"><label>Search archive<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}} placeholder="Application ID, applicant, or deceased" /></label><label>Record type<select value={kind} onChange={event=>{setKind(event.target.value);setPage(1);}}><option value="all">All archived records</option><option value="application">Applications</option><option value="transfer">Transfer requests</option></select></label></div>
    {(data.error || error) && <p role="alert" className="mayor-archive-error">{error || data.error}</p>}
    {data.loading ? <p role="status">Loading archive…</p> : !rows.length ? <p className="mayor-archive-empty">No archived records match this view.</p> : rows.slice((current-1)*10,current*10).map(row => <article className="mayor-archive-card" key={row.id}>
      <div><span className="mayor-archive-kind">{row.kind==='transfer'?'Transfer request':'Application'} · {row.record.status.replaceAll('_',' ')}</span><h3>{row.record.reference}</h3><p>{row.record.applicant}{row.record.deceased ? ` · For ${row.record.deceased}`:''}</p><small>Archived {date(row.archived_at)} by {row.archived_by_name || 'Office account'}</small></div>
      <button type="button" className="btn btn-ghost btn-sm" disabled={data.busy} onClick={()=>restore(row)}>Restore</button>
      <details><summary>View archived details</summary><dl>{[
        ['Submitted',date(row.record.submitted_at)],['Original status',row.record.status.replaceAll('_',' ')],
        ['Location',row.record.location || 'Not assigned'],['Archive reason',row.reason || 'No additional reason recorded'],
        ['Closure reason',row.record.closure_reason || 'Not recorded'],
      ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {row.record.message && <p><strong>Request:</strong> {row.record.message}</p>}{row.record.reply && <p><strong>Office reply:</strong> {row.record.reply}</p>}
      </details>
    </article>)}
    {!data.loading && rows.length>0 && <footer><span>{rows.length} archived records · Page {current} of {pages}</span><nav aria-label="Archive pages"><button type="button" className="btn btn-ghost btn-sm" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><button type="button" className="btn btn-ghost btn-sm" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></nav></footer>}
    {legacyRows.length>0 && <details className="mayor-archive-legacy"><summary>Previous archive entries saved on this device ({legacyRows.length})</summary><p>These earlier entries are kept for reference. Their saved status may differ from the current record. They have not been imported into the office archive.</p>{legacyRows.map((row,index)=><p key={`${row.id}-${index}`}><strong>{row.application_id || row.id}</strong> · {row.applicant_name} · {row.deceased_name}</p>)}</details>}
  </section>;
}
