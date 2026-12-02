import { useEffect, useState } from 'react';
import { fetchNotificationLogs } from '../../../api.js';
import './NotificationLogs.css';

const emptyFilters = { search: '', status: '', date_from: '', date_to: '' };
const timestamp = value => value ? new Date(value).toLocaleString('en-PH', {
  timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
}) : 'Not recorded';

export default function NotificationLogs() {
  const [channel, setChannel] = useState('email');
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setLoading(true); setError('');
    const params = Object.fromEntries(Object.entries({ ...filters, channel, page }).filter(([, value]) => value !== ''));
    fetchNotificationLogs(params, controller.signal).then(result => {
      if (current) setData(result);
    }).catch(err => {
      if (current) setError(err.message || 'Unable to load notification logs.');
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; controller.abort(); };
  }, [channel, filters, page, refresh]);

  const changeChannel = value => {
    if (value === channel) return;
    setChannel(value); setPage(1); setDraft(emptyFilters); setFilters(emptyFilters); setData(null);
  };
  const reset = () => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); };
  const invalidDates = draft.date_from && draft.date_to && draft.date_from > draft.date_to;
  const emailIssues = channel === 'email' ? data?.email_configuration_issues : null;

  return <section className="notification-logs" aria-labelledby="notification-logs-title">
    <header className="notification-logs-heading">
      <div><span className="notification-logs-eyebrow">Mayor’s Office · Communications</span><h1 id="notification-logs-title">Email &amp; SMS Logs</h1><p>Review recorded application notifications, recipients and sending outcomes.</p></div>
      <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh logs</button>
    </header>
    <div className="notification-logs-channels" role="group" aria-label="Notification channel">
      {['email', 'sms'].map(value => <button key={value} type="button" aria-pressed={channel === value} className={channel === value ? 'active' : ''} onClick={() => changeChannel(value)}>{value === 'email' ? 'Email logs' : 'SMS logs'}</button>)}
    </div>
    <form className="notification-log-filters" onSubmit={event => { event.preventDefault(); if (!invalidDates) { setFilters({ ...draft }); setPage(1); } }}>
      <label className="notification-log-search">Search<input type="search" className="field-input" maxLength={200} value={draft.search} onChange={event => setDraft({ ...draft, search: event.target.value })} placeholder="Recipient, application ID or message" /></label>
      <label>Status<select className="field-input" value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}><option value="">All statuses</option>{data?.status_choices.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>
      <label>From<input type="date" className="field-input" value={draft.date_from} max={draft.date_to || undefined} onChange={event => setDraft({ ...draft, date_from: event.target.value })} /></label>
      <label>To<input type="date" className="field-input" value={draft.date_to} min={draft.date_from || undefined} onChange={event => setDraft({ ...draft, date_to: event.target.value })} /></label>
      <div className="notification-log-filter-actions"><button className="btn btn-primary" disabled={loading || !!invalidDates}>Apply filters</button><button type="button" className="btn btn-ghost" onClick={reset}>Clear</button></div>
      {invalidDates && <p className="notification-log-filter-error" role="alert">From date must not be later than To date.</p>}
    </form>
    {!!emailIssues?.length && <p className="notification-log-state" role="status">
      Brevo needs these settings on the backend before it can queue new emails <strong>{emailIssues.join(', ')}</strong>.
    </p>}
    {emailIssues?.length === 0 && data?.results.some(record => record.status === 'provider_not_configured') &&
      <p className="notification-log-note">Brevo settings are now present. Older blocked emails keep their recorded status until reviewed for requeue.</p>}
    <p className="notification-log-note">“Accepted by provider” means the provider accepted the message; delivery is not yet confirmed. Dates are shown in Philippine time. This list includes queued and unsent records.</p>
    {loading ? <div className="notification-log-state" role="status">Loading {channel} logs…</div> : error ? <div className="notification-log-state" role="alert"><p>{error}</p><button type="button" className="btn btn-primary" onClick={() => setRefresh(value => value + 1)}>Try again</button></div> : !data?.results.length ? <div className="notification-log-state"><h2>No {channel} logs found</h2><p>There are no recorded notifications matching these filters.</p></div> : <>
      <div className="notification-log-results" key={`${channel}-${data.page}-${refresh}`}>
        {data.results.map(record => <article className="notification-log-card" key={record.id}>
          <div className="notification-log-card-heading"><div><h2>{record.subject || record.event}</h2><p>{record.application_id || 'No linked application'} · {record.event}</p></div><span className={`notification-log-status is-${record.status}`}>{record.status_label}</span></div>
          <dl className="notification-log-meta"><div><dt>Recipient</dt><dd>{record.recipient_name || 'Name unavailable'}<span>{record.recipient || 'No valid destination recorded'}</span></dd></div><div><dt>Created</dt><dd>{timestamp(record.created_at)}</dd></div><div><dt>{channel === 'email' ? 'Processing started' : 'Sent timestamp'}</dt><dd>{timestamp(channel === 'email' ? record.attempted_at : record.sent_at)}</dd></div></dl>
          <details className="notification-log-details"><summary>View message and status details</summary><h3>Recorded message</h3><div className="notification-log-message">{record.message || 'No message recorded.'}</div><dl><div><dt>Provider message ID</dt><dd>{record.provider_message_id || 'Not recorded'}</dd></div>{record.error_message && <div><dt>Status details</dt><dd>{record.error_message}</dd></div>}</dl></details>
        </article>)}
      </div>
      <nav className="notification-log-pagination" aria-label="Notification log pages"><span role="status">Showing {(data.page - 1) * data.page_size + 1}–{Math.min(data.page * data.page_size, data.count)} of {data.count} records</span><div><button type="button" className="btn btn-ghost" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button><span>Page {data.page} of {data.total_pages}</span><button type="button" className="btn btn-ghost" disabled={data.page >= data.total_pages} onClick={() => setPage(data.page + 1)}>Next</button></div></nav>
    </>}
  </section>;
}
