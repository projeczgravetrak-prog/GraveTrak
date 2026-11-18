const icons = {
  applications: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></>,
  pending: <><rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 2v4M15 2v4M8 11h8M8 15h5"/></>,
  approval: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  available: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 17.5l2.5 2.5 4.5-6"/></>,
  reserved: <><path d="M6 3h12v18l-6-4-6 4Z"/><path d="M9 8h6M9 11h4"/></>,
  occupied: <><path d="m12 3 8 4v6c0 4-8 8-8 8s-8-4-8-8V7Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></>,
  verification: <><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5M10.5 7v4M10.5 14h.01"/></>,
};

export default function MayorSummaryCards({ cards }) {
  return <div className="mayor-summary-grid" role="region" aria-label="Executive dashboard summary">
    {cards.map(card => <article key={card.id} className="mayor-stat-card mayor-summary-card"
      data-metric={card.id} data-tone={card.tone} aria-label={card.label}>
      <div className="mayor-summary-card-header">
        <span className="mayor-summary-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[card.id]}</svg>
        </span>
        <span className="mayor-summary-label">{card.label}</span>
      </div>
      <div className="mayor-summary-value">{card.value}</div>
      <div className="mayor-summary-note">{card.note}</div>
    </article>)}
  </div>;
}
