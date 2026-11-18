import { useEffect, useState } from 'react';
import { useRef } from 'react';
import { fetchOperationsReports, submitOperationsReport, acknowledgeOperationsReport, archiveOperationsReport, restoreOperationsReport } from '../../../api.js';
import { submissionTab, SUBMISSION_TABS } from '../../../utils/cemetery-staff/reportSubmissions.js';
import { downloadReportWorkbook } from '../../../utils/shared/reports/reportWorkbook.js';
import ReportApplications from './ReportApplications.jsx';
import CemeteryReports from './CemeteryReports.jsx';

export default function ReportSubmissions({ role, analytics, canSubmit, archiveOnly = false, initialTab = 'pending', onOpenArchive, onRestored, onArchiveCount }) {
  const [reports, setReports] = useState([]);
  const [tab, setTab] = useState(initialTab === 'acknowledged' ? 'acknowledged' : 'pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [compose, setCompose] = useState(false);
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState('');
  const revision = useRef(0);
  const mutationPending = useRef(false);
  const tabs = ['pending', 'acknowledged'];
  const visibleReports = reports.filter(report => submissionTab(report, role) === (archiveOnly ? 'archived' : tab));
  useEffect(() => {
    if (role === 'staff' && !loading && !error) onArchiveCount?.(reports.filter(report => report.is_archived).length);
  }, [reports, role, loading, error, onArchiveCount]);
  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    async function load() {
      if (running || mutationPending.current) return;
      running = true;
      const version = revision.current;
      try {
        const data = await fetchOperationsReports(controller.signal);
        if (!controller.signal.aborted && !mutationPending.current && version === revision.current) { setReports(data); setError(''); }
      } catch (err) { if (!controller.signal.aborted && !mutationPending.current && version === revision.current) setError(err.message); }
      finally { running = false; if (!controller.signal.aborted) setLoading(false); }
    }
    load(); const timer = setInterval(load, 15000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [refresh]);
  async function submit() {
    if (archiveOnly || busy || mutationPending.current || !canSubmit || !analytics) return;
    mutationPending.current = true;
    revision.current++; setBusy(true); setError('');
    try {
      const report = await submitOperationsReport({ title: `Cemetery Operations · ${analytics.from} to ${analytics.to}`, period_from: analytics.from, period_to: analytics.to, notes });
      revision.current++;
      setReports(items => [report, ...items.filter(item => item.id !== report.id)]);
      setCompose(false); setNotes(''); setTab('pending'); setMessage('Report submitted to the Mayor’s Office.');
    } catch (err) { setError(err.message); }
    finally { revision.current++; mutationPending.current = false; setBusy(false); }
  }
  async function acknowledge(report) {
    if (busy || mutationPending.current) return;
    mutationPending.current = true;
    revision.current++; setBusy(true); setError('');
    try {
      const updated = await acknowledgeOperationsReport(report.id);
      revision.current++;
      setReports(items => items.map(item => item.id === updated.id ? updated : item));
      setTab('acknowledged'); setMessage('Report acknowledged.');
    } catch (err) { setError(err.message); }
    finally { revision.current++; mutationPending.current = false; setBusy(false); }
  }
  async function changeArchive(report, restore = false) {
    if (busy || mutationPending.current || role !== 'staff') return;
    mutationPending.current = true;
    revision.current++; setBusy(true); setError(''); setMessage('');
    try {
      const updated = restore ? await restoreOperationsReport(report.id) : await archiveOperationsReport(report.id, archiveReason.trim());
      revision.current++;
      const updatedReports = reports.map(item => item.id === updated.id ? updated : item);
      setReports(updatedReports);
      onArchiveCount?.(updatedReports.filter(item => item.is_archived).length);
      setArchiveTarget(null); setArchiveReason('');
      setTab(updated.status);
      setMessage(restore ? `Report restored to Reports → ${SUBMISSION_TABS[updated.status]}.` : 'Report moved to Archive → Reports in the sidebar. It remains available for review by the Mayor’s Office.');
      if (restore) onRestored?.(updated);
    } catch (err) { setError(err.message); }
    finally { revision.current++; mutationPending.current = false; setBusy(false); }
  }
  return <section style={{ marginTop: 28 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}><div><h3 style={{ margin: '0 0 6px' }}>{archiveOnly ? 'Archived Operations Reports' : 'Submitted Operations Reports'}</h3><p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{archiveOnly ? 'Your archived submissions, saved report contents, and acknowledgements. Restore a report to return it to the Reports page.' : role === 'staff' ? 'Your submitted reports and acknowledgments from the Mayor’s Office. Archived submissions are in Archive → Reports in the sidebar.' : 'Reports submitted by Cemetery Staff for your review.'}</p></div><div style={{ display: 'flex', gap: 8, alignItems: 'start' }}><button className="btn btn-ghost btn-sm" onClick={() => setRefresh(value => value + 1)}>Refresh</button>{role === 'staff' && !archiveOnly && <button className="btn btn-primary btn-sm" disabled={!canSubmit || busy} onClick={() => { setCompose(true); setMessage(''); }}>Submit Generated Report</button>}</div></div>
    {role === 'staff' && !archiveOnly && !canSubmit && !compose && <p role="status" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Generate the selected report and wait for it to finish loading before submitting. Leave both dates empty for Overall.</p>}
    {compose && role === 'staff' && !archiveOnly && <div style={{ padding: 20, border: '1px solid var(--border)', borderRadius: 12, marginBottom: 16, background: 'var(--bg-card)' }}>
      <h4>Submit to Mayor’s Office</h4><p>Period: {analytics?.from} to {analytics?.to}</p><p style={{ fontSize: 12 }}>The server will save the current figures and burial records for this period. This report will appear as Pending.</p>
      <label htmlFor="report-submission-notes">Optional notes</label><textarea id="report-submission-notes" maxLength={10000} value={notes} onChange={event => setNotes(event.target.value)} style={{ display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 100, margin: '8px 0 16px', background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }} />
      {!canSubmit && <p>Generate the selected period before submitting.</p>}
      <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-primary" disabled={busy || !canSubmit} onClick={submit}>{busy ? 'Submitting…' : 'Confirm Submission'}</button><button className="btn btn-ghost" disabled={busy} onClick={() => setCompose(false)}>Cancel</button></div>
    </div>}
    {error && <p role="alert" className="application-error">{error}</p>}{message && <p role="status">{message}</p>}
    {message.startsWith('Report moved to Archive') && !archiveOnly && role === 'staff' && onOpenArchive && <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }} onClick={onOpenArchive}>View in Archive</button>}
    {!archiveOnly && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }} role="group" aria-label="Submitted report status">{tabs.map(status => <button key={status} className={`btn btn-sm ${tab === status ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={tab === status} onClick={() => { setTab(status); setArchiveTarget(null); }}>{SUBMISSION_TABS[status]} ({reports.filter(report => submissionTab(report, role) === status).length})</button>)}</div>}
    {loading ? <p role="status">Loading submitted reports…</p> : visibleReports.map(report => <details key={report.id} style={{ padding: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, marginBottom: 12 }}>
      <summary style={{ cursor: 'pointer' }}><strong>{report.title}</strong><div style={{ fontSize: 12, marginTop: 8, color: 'var(--text-secondary)' }}>Report #{report.id} · {report.author} · {new Date(report.submitted_at).toLocaleString()}</div></summary>
      <p>Period: {report.period_from} to {report.period_to}</p>
      {archiveOnly && report.is_archived && <div style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 8, marginBottom: 12 }}><p>Archived by {report.archived_by_name} · {new Date(report.archived_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</p><p>Submission status: {SUBMISSION_TABS[report.status]}. The Mayor’s Office can still review this report.</p>{report.archive_reason && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{report.archive_reason}</p>}</div>}
      {!report.snapshot.staff_operations && <ul>{Object.entries(report.snapshot.metrics || {}).map(([key, value]) => <li key={key}>{key.replaceAll('_', ' ')}: <strong>{value}</strong></li>)}</ul>}
      {report.notes && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{report.notes}</p>}
      {report.snapshot.staff_operations ? <CemeteryReports report={report.snapshot} /> : report.snapshot.application_records && <ReportApplications report={report.snapshot} />}
      {report.acknowledged_at && <p>Acknowledged by {report.acknowledged_by_name} · {new Date(report.acknowledged_at).toLocaleString()}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => { setBusy(true); try { await downloadReportWorkbook({ ...report.snapshot, from: report.period_from, to: report.period_to }, 'staff'); } catch (err) { setError(err.message); } finally { setBusy(false); } }}>Export Submitted Excel</button>{role === 'mayor' && report.status === 'pending' && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => acknowledge(report)}>Acknowledge Report</button>}{role === 'staff' && (report.is_archived ? <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => changeArchive(report, true)}>Restore report</button> : <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setArchiveTarget(report); setArchiveReason(''); setError(''); setMessage(''); }}>Archive report</button>)}</div>
      {archiveTarget?.id === report.id && <div style={{ marginTop: 16, padding: 16, border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg-surface)' }}>
        <h4 style={{ marginTop: 0 }}>Archive this submitted report?</h4><p>Report #{report.id}: {report.title}</p><p>This moves it to Archive → Reports in the sidebar. The saved report and acknowledgement remain available, and the Mayor’s Office can still review it.</p>
        <label htmlFor={`archive-report-${report.id}`}>Archive reason (optional)</label><textarea id={`archive-report-${report.id}`} rows={2} maxLength={500} value={archiveReason} disabled={busy} onChange={event => setArchiveReason(event.target.value)} style={{ display: 'block', width: '100%', boxSizing: 'border-box', margin: '8px 0 12px', padding: 10, border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', background: 'var(--bg-card)' }}/>
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => changeArchive(report)}>{busy ? 'Archiving…' : 'Confirm archive'}</button><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setArchiveTarget(null)}>Cancel</button></div>
      </div>}
    </details>)}
    {!loading && !error && !visibleReports.length && <p style={{ padding: 20, border: '1px solid var(--border)', borderRadius: 12, color: 'var(--text-secondary)' }}>{archiveOnly ? 'No archived operations reports.' : tab === 'pending' ? 'No pending submissions.' : 'No reports acknowledged yet.'}{role === 'staff' && !archiveOnly && tab === 'pending' ? ' Generate a report above, then choose Submit Generated Report.' : ''}</p>}
  </section>;
}
