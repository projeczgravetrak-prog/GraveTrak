import './CitizenTrackingList.css';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric',
});

function trackingDate(date) {
  const time = Date.parse(date);
  return Number.isFinite(time) ? dateFormat.format(time) : date;
}

export function CitizenTrackingStatus({ item }) {
  return (
    <span className="citizen-tracking-status" style={{ '--tracking-status': item.statusColor }}>
      {item.status}
    </span>
  );
}

function TrackingSummary({ item }) {
  const interview = item.rawStatus === 'for_interview' && item.interviewDate;
  const showFacts = item.assignmentLocation || item.isBurialCompleted || interview;
  if (!showFacts) return <p className="citizen-tracking-note">{item.detail}</p>;

  return (
    <dl className="citizen-tracking-facts">
      {item.assignmentLocation && (
        <div className="citizen-tracking-location">
          <dt>Burial location</dt>
          <dd>{item.assignmentLocation}</dd>
        </div>
      )}
      {item.isBurialCompleted && (
        <div>
          <dt>Burial date</dt>
          <dd>{item.confirmedBurialDate ? trackingDate(item.confirmedBurialDate) : 'Date unavailable'}</dd>
        </div>
      )}
      {interview && (
        <div>
          <dt>Interview appointment</dt>
          <dd>{[trackingDate(item.interviewDate), item.interviewTime, item.interviewLocation].filter(Boolean).join(' · ')}</dd>
        </div>
      )}
      {item.nextStep && (
        <div>
          <dt>Next step</dt>
          <dd>{item.nextStep}</dd>
        </div>
      )}
      {item.rawStatus === 'scheduled' && (
        <div>
          <dt>Burial schedule</dt>
          <dd>{item.detail}</dd>
        </div>
      )}
    </dl>
  );
}

export default function CitizenTrackingList({
  listRef, items, total, page, pageCount, pageSize, onPageChange,
  onDetails, onContact, onTransfer, onCancel, requestBusy,
}) {
  return (
    <div className="citizen-tracking" ref={listRef}>
      <div className="citizen-tracking-heading">
        <h2>Your requests</h2>
        <span aria-live="polite">
          {pageCount > 1
            ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} requests`
            : `${total} ${total === 1 ? 'request' : 'requests'}`}
        </span>
      </div>
      {items.length ? (
        <div className="citizen-tracking-cards">
          {items.map(item => (
            <article className="citizen-tracking-card" key={item.id}>
              <header className="citizen-tracking-card-header">
                <div className="citizen-tracking-identity">
                  <h3>{item.deceased || item.type}</h3>
                  <p>{item.deceased && <span>{item.type}</span>}<span>{item.id}</span></p>
                </div>
                <CitizenTrackingStatus item={item} />
              </header>
              <div className="citizen-tracking-bottom">
                <TrackingSummary item={item} />
                <div className="citizen-tracking-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onDetails(item)}>
                    {item.rawStatus === 'action_required' ? 'Review corrections' : 'View details'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onContact(item)}>Contact us</button>
                  {item.canRequestTransfer && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onTransfer(item)}>Transfer plot</button>
                  )}
                  {item.canCancel && (
                    <button type="button" className="btn btn-ghost btn-sm tracking-cancel" disabled={requestBusy} onClick={() => onCancel(item)}>
                      {item.type === 'Plot Transfer Request' ? 'Cancel request' : 'Cancel application'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : <p className="citizen-tracking-empty">Your submitted applications and transfer requests will appear here.</p>}
      {pageCount > 1 && (
        <nav className="citizen-tracking-pagination" aria-label="Application tracking pages">
          <button type="button" className="btn btn-ghost btn-sm" disabled={page === 1} onClick={() => onPageChange(page - 1)}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page === pageCount} onClick={() => onPageChange(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  );
}
