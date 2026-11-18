import { useEffect, useRef, useState } from 'react';
import { fetchOfficeAuditExport, fetchOfficeAuditLogs } from '../../../api.js';
import { officeAuditLabels, ownOfficeAuditPage } from '../../../utils/shared/officeAudit.js';
import './OfficeAuditLogs.css';

const dateLabel = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-PH', { timeZone: 'Asia/Manila' });
};

export default function OfficeAuditLogs({ office, onClose }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const dialog = useRef(null);
  const close = useRef(null);
  const exportController = useRef(null);
  const label = officeAuditLabels[office] || 'Office';

  useEffect(() => {
    const controller = new AbortController();
    setData(null); setLoading(true); setError('');
    fetchOfficeAuditLogs(page, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(ownOfficeAuditPage(result, office)); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load audit logs.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [office, page, refresh]);

  useEffect(() => {
    const previous = document.activeElement;
    close.current?.focus();
    return () => { exportController.current?.abort(); if (previous?.isConnected) previous.focus(); };
  }, []);

  const exportLogs = async () => {
    if (exporting) return;
    const controller = new AbortController();
    exportController.current = controller;
    setExporting(true); setExportError('');
    try {
      const { blob, filename } = await fetchOfficeAuditExport(controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setPage(1); setRefresh(value => value + 1);
    } catch (failure) {
      if (!controller.signal.aborted) setExportError(failure.message);
    } finally { if (!controller.signal.aborted) setExporting(false); }
  };

  const keyDown = event => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    if (event.key !== 'Tab') return;
    const elements = [...dialog.current.querySelectorAll('button:not(:disabled), [tabindex="0"]')];
    const first = elements[0], last = elements.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };

  return <div className="modal-overlay open office-audit-overlay" onClick={onClose} onKeyDown={keyDown}>
    <section className="modal office-audit-modal" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="office-audit-title" onClick={event => event.stopPropagation()}>
      <header className="office-audit-header">
        <div><h2 id="office-audit-title">{label} audit logs</h2><p>Recorded activity from your office. Times shown in Manila time.</p></div>
        <button ref={close} type="button" className="office-audit-close" aria-label="Close audit logs" onClick={onClose}>×</button>
      </header>
      <div className="office-audit-toolbar">
        <span>{loading ? 'Loading…' : data ? `${data.count} recorded ${data.count === 1 ? 'event' : 'events'}` : 'Office activity'}</span>
        <div><button className="btn btn-ghost" type="button" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh</button><button className="btn btn-primary" type="button" disabled={exporting} onClick={exportLogs}>{exporting ? 'Exporting…' : 'Export office logs'}</button></div>
      </div>
      <div className="office-audit-body" aria-busy={loading}>
        {exportError && <p className="office-audit-error" role="alert">{exportError}</p>}
        {loading ? <p className="office-audit-message" role="status">Loading your office audit logs…</p>
          : error ? <div className="office-audit-message" role="alert"><p>{error}</p><button type="button" className="btn btn-ghost" onClick={() => setRefresh(value => value + 1)}>Retry</button></div>
            : data?.results.length ? <table className="office-audit-table"><thead><tr><th>Date &amp; time</th><th>User</th><th>Action &amp; details</th></tr></thead><tbody>{data.results.map(row => <tr key={row.id}>
              <td data-label="Date & time"><time dateTime={row.created_at}>{dateLabel(row.created_at)}</time></td><td data-label="User">{row.user}</td><td data-label="Action & details"><strong>{row.action}</strong>{row.details && <p>{row.details}</p>}</td>
            </tr>)}</tbody></table>
              : <div className="office-audit-message"><p>No recorded activity for your office yet.</p><small>New activity will appear here as your office uses the system.</small></div>}
      </div>
      <footer className="office-audit-pagination"><button type="button" className="btn btn-ghost" disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><span aria-live="polite">Page {data?.page || page} of {data?.total_pages || 1}</span><button type="button" className="btn btn-ghost" disabled={loading || !data || page >= data.total_pages} onClick={() => setPage(value => value + 1)}>Next</button></footer>
    </section>
  </div>;
}
