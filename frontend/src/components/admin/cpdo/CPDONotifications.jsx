import { useEffect, useRef } from 'react';
import './CPDONotifications.css';

export default function CPDONotifications({ open, onToggle, onClose, data, onOpen, onViewAll }) {
  const container = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!container.current?.contains(event.target)) onClose(); };
    const escape = event => { if (event.key === 'Escape') { onClose(); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open, onClose]);
  const count = data.updates.length;
  return <div className="cpdo-notifications" ref={container}>
    <button ref={trigger} type="button" className="topbar-btn cpdo-notifications-trigger" aria-label={`CPDO notifications${count ? `, ${count} unread` : ''}`} aria-expanded={open} aria-controls="cpdo-notification-list" onClick={onToggle} title="Notifications">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      {count > 0 && <span className="cpdo-notifications-badge" aria-hidden="true">{count >= 50 ? '50+' : count}</span>}
    </button>
    {open && <section id="cpdo-notification-list" className="cpdo-notifications-dropdown" aria-labelledby="cpdo-notification-title">
      <header><div><div className="cpdo-notifications-heading"><h2 id="cpdo-notification-title">Notifications</h2><span className={`cpdo-notifications-status${count ? ' has-unread' : ''}`}>{count ? `${count >= 50 ? '50+' : count} new` : 'Up to date'}</span></div><p>Maintenance requests and staff updates</p></div><button type="button" className="cpdo-notifications-close" aria-label="Close notifications" onClick={() => { onClose(); trigger.current?.focus(); }}>{'\u00d7'}</button></header>
      {data.error && <div className="cpdo-notifications-error" role="alert">{data.error}<button type="button" onClick={() => data.refresh()}>Retry</button></div>}
      {data.loading ? <p className="cpdo-notifications-empty" role="status">Loading notifications...</p> : <div className="cpdo-notifications-items" role="region" aria-label="CPDO updates" tabIndex={0}>
        {count ? data.updates.map(notice => <button type="button" className="cpdo-notifications-item" key={notice.id} onClick={() => onOpen(notice)}><span className="cpdo-notifications-dot" aria-hidden="true"/><span><strong>{notice.title}</strong><span>{notice.message}</span><small>Maintenance #{notice.report_id}</small></span></button>) : !data.error && <p className="cpdo-notifications-empty">You're all caught up. No unread notifications.</p>}
      </div>}
      <footer><button type="button" onClick={onViewAll}>View all maintenance requests</button></footer>
    </section>}
  </div>;
}
