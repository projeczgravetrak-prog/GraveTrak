import { useEffect, useRef, useState } from 'react';
import './MayorNotifications.css';

const timestampFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit',
});

function NoticeTime({ value }) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : <time dateTime={date.toISOString()}>{timestampFormat.format(date)}</time>;
}

export default function MayorNotifications({
  open, onToggle, onClose, containerRef, notices, loading, error, onRetry, onOpen,
}) {
  const trigger = useRef(null);
  const openingRef = useRef(false);
  const [openingId, setOpeningId] = useState(null);
  const [openError, setOpenError] = useState('');
  async function openNotice(notice) {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpeningId(notice.id);
    setOpenError('');
    try {
      const opened = await onOpen(notice);
      if (opened === false) setOpenError('This application could not be opened. Please try again.');
    } catch (failure) {
      setOpenError(failure.message || 'This update could not be opened. Please try again.');
    } finally {
      openingRef.current = false;
      setOpeningId(null);
    }
  }
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!containerRef.current?.contains(event.target)) onClose(); };
    const escape = event => {
      if (event.key === 'Escape') { onClose(); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, onClose, containerRef]);

  const count = notices.length;
  const badge = count > 99 ? '99+' : count;
  return <div className="mayor-notifications" ref={containerRef}>
    <button type="button" ref={trigger} className="topbar-btn mayor-notifications-trigger"
      aria-label={'CMO notifications' + (count ? ', ' + count + ' updates' : '')}
      aria-expanded={open} aria-controls="mayor-notification-menu" title="Notifications" onClick={onToggle}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
      </svg>
      {count > 0 && <span className="mayor-notifications-badge" aria-hidden="true">{badge}</span>}
    </button>
    {open && <section id="mayor-notification-menu" className="dropdown-menu mayor-notifications-menu" aria-labelledby="mayor-notification-title">
      <header className="mayor-notifications-header">
        <div>
          <div className="mayor-notifications-heading">
            <h2 id="mayor-notification-title">Notifications</h2>
            <span className={'mayor-notifications-status' + (count ? ' has-updates' : '')}>
              {count ? count + ' updates' : loading ? 'Loading' : error ? 'Unavailable' : 'Up to date'}
            </span>
          </div>
          <p>Applications and cemetery updates</p>
        </div>
        <button type="button" className="mayor-notifications-close" aria-label="Close notifications"
          onClick={() => { onClose(); trigger.current?.focus(); }}>{'\u00d7'}</button>
      </header>
      {error && <div className="mayor-notifications-error" role="alert">
        <span>{error}</span><button type="button" onClick={onRetry}>Retry</button>
      </div>}
      {openError && <p className="mayor-notifications-error" role="alert">{openError}</p>}
      <div className="mayor-notifications-list" role="region" aria-label="CMO updates" tabIndex={0}>
        {count ? notices.map(notice => <button type="button" className="mayor-notifications-item" key={notice.id}
          data-notice-kind={notice.kind} disabled={openingId !== null} aria-busy={openingId === notice.id} onClick={() => openNotice(notice)}>
          <span className="mayor-notifications-card">
            <strong><span className="mayor-notifications-dot" aria-hidden="true"/>{notice.title}</strong>
            <span className="mayor-notifications-message">{notice.message}</span>
            <NoticeTime value={notice.date}/>
          </span>
          <span className="mayor-notifications-action">{openingId === notice.id ? 'Opening...' : notice.action}<span aria-hidden="true"> →</span></span>
        </button>) : <p className="mayor-notifications-empty" role="status">
          {loading ? 'Loading notifications...' : error ? 'Application updates are temporarily unavailable.' : 'No updates to show. New office updates will appear here.'}
        </p>}
      </div>
    </section>}
  </div>;
}
