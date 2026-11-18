import { useEffect, useState } from 'react';
import './NicheSectionSelector.css';

const PAGE_SIZE = 8;
export default function NicheSectionSelector({ sections, selected, cemetery, counts, normalize, onSelect }) {
  const selectedIndex = sections.findIndex(section => normalize(section) === normalize(selected));
  const [page, setPage] = useState(() => Math.max(0, Math.floor(selectedIndex / PAGE_SIZE)));
  const pages = Math.max(1, Math.ceil(sections.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  // Follow selections from search/records and cemetery changes, while allowing
  // users to browse other pages without changing the displayed niche wall.
  useEffect(() => {
    setPage(Math.max(0, Math.floor(selectedIndex / PAGE_SIZE)));
  }, [selected, selectedIndex, cemetery]);
  const start = currentPage * PAGE_SIZE;
  return <div className="niche-section-selector">
    <div className="niche-section-buttons" role="group" aria-label="Select cemetery section">
      {sections.slice(start, start + PAGE_SIZE).map(section => {
        const active = normalize(selected) === normalize(section);
        return <button type="button" key={section} className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={active} onClick={() => onSelect(section)}>
          <strong>{section}</strong>
          <small>{['available', 'occupied', 'maintenance'].map(status => `${counts.get(normalize(section))?.[status] || 0} ${status}`).join(' \u00b7 ')}</small>
        </button>;
      })}
      {!sections.length && <span>No sections loaded for this cemetery.</span>}
    </div>
    {sections.length > PAGE_SIZE && <nav className="niche-section-pagination" aria-label="Section pages">
      <span role="status">{start + 1}-{Math.min(start + PAGE_SIZE, sections.length)} of {sections.length} sections</span>
      <div><button type="button" className="btn btn-ghost btn-sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <span>Page {currentPage + 1} of {pages}</span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>Next</button></div>
    </nav>}
  </div>;
}
