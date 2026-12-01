import { useEffect, useId, useRef } from 'react';
import './MaintenanceNotifications.css';

export default function MaintenanceNotifications({ open, onToggle, onClose, data, onOpen, onViewAll }) {
  const id = useId();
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
  const badge = count >= 50 ? '50+' : count;
  const closeAndFocus = () => {
    onClose();
    trigger.current?.focus();
  };

  return (
    <div className="maintenance-notifications" ref={container}>
      <button ref={trigger} type="button" className="topbar-btn maintenance-notifications-trigger"
        aria-label={`Maintenance notifications${count ? `, ${badge} unread` : ''}`}
        aria-expanded={open} aria-controls={open ? `${id}-list` : undefined} onClick={onToggle} title="Notifications">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        {count > 0 && <span className="maintenance-notifications-badge" aria-hidden="true">{badge}</span>}
      </button>
      {open && (
        <section id={`${id}-list`} className="maintenance-notifications-dropdown" aria-labelledby={`${id}-title`}>
          <header>
            <div>
              <div className="maintenance-notifications-heading">
                <h2 id={`${id}-title`}>Notifications</h2>
                {!data.loading && !data.error && <span className={`maintenance-notifications-status${count ? ' has-unread' : ''}`}>{count ? `${badge} new` : 'Up to date'}</span>}
              </div>
              <p>Maintenance requests and repair updates</p>
            </div>
            <button type="button" className="maintenance-notifications-close"
              aria-label="Close notifications" onClick={closeAndFocus}>{'\u00d7'}</button>
          </header>
          {data.error && <div className="maintenance-notifications-error" role="alert">{data.error}<button type="button" onClick={() => data.refresh()}>Retry</button></div>}
          {data.loading ? <p className="maintenance-notifications-empty" role="status">Loading notifications...</p> : (
            <div className="maintenance-notifications-items" role="region" aria-label="Maintenance updates" tabIndex={0}>
              {count ? data.updates.map(notice => (
                <button type="button" className="maintenance-notifications-item" key={notice.id} onClick={() => onOpen(notice)}>
                  <span className="maintenance-notifications-dot" aria-hidden="true"/>
                  <span><strong>{notice.title}</strong><span>{notice.message}</span></span>
                </button>
              )) : !data.error && <p className="maintenance-notifications-empty">You're all caught up. No unread notifications.</p>}
            </div>
          )}
          <footer><button type="button" onClick={onViewAll}>View all maintenance requests</button></footer>
        </section>
      )}
    </div>
  );
}
