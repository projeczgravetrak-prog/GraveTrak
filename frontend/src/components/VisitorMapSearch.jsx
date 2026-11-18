import { useEffect, useId, useRef, useState } from 'react';
import { ASSIGNED_STATUS_LABEL } from '../utils/shared/inventory/inventoryStatus.js';

export function VisitorMapIcon({ name, ...props }) {
  const paths = {
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    pin: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
    back: <path d="M19 12H5m6-6-6 6 6 6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10h.01" /></>,
    office: <><path d="M4 21V5h16v16M2 21h20M9 21v-5h6v5M8 9h1m6 0h1M8 12h1m6 0h1" /></>,
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
    moon: <path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z" />,
    chevron: <path d="m6 9 6 6 6-6" />,
    layers: <><path d="m12 3 10 6-10 6L2 9l10-6Zm-9 11 9 5 9-5M3 18l9 5 9-5" /></>,
  };
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.pin}</svg>;
}

const statusLabels = { occupied: 'Occupied', reserved: ASSIGNED_STATUS_LABEL, available: 'Available', maintenance: 'Maintenance' };
function resultName(record) {
  if (record.text) return record.text;
  if (record.status === 'occupied' && record.name && !record.name.includes('Available')) return record.name;
  return record.grave_id || record.id || 'Grave record';
}

export default function VisitorMapSearch({ query, onQueryChange, open, onOpen, onClose,
  results, recent, loading, onSelect, onRemoveRecent, onClearRecent, inputRef }) {
  const localInput = useRef(null);
  const input = inputRef || localInput;
  const listId = useId();
  const [highlighted, setHighlighted] = useState(-1);
  const hasQuery = Boolean(query.trim());
  const items = hasQuery ? results : recent;
  useEffect(() => { setHighlighted(-1); }, [query, items.length]);

  const select = record => {
    if (!record) return;
    onSelect(record);
    onClose();
    onQueryChange('');
    input.current?.blur();
  };
  const handleKeyDown = event => {
    if (event.key === 'Escape') { onClose(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      onOpen();
      if (items.length) setHighlighted(index => {
        if (index < 0 || index >= items.length) return event.key === 'ArrowDown' ? 0 : items.length - 1;
        return (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      });
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (open && items.length) select(items[highlighted < 0 || highlighted >= items.length ? 0 : highlighted]);
      else onOpen();
    }
  };

  return <div className={`search-container map-fab visitor-map-search${open ? ' is-open' : ''}`}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) onClose(); }}>
    <label className="visitor-search-field" htmlFor={`${listId}-input`}>
      <span className="visitor-search-label">Find a loved one</span>
      <input ref={input} id={`${listId}-input`} type="search" autoComplete="off" spellCheck="false"
        placeholder="Name, grave ID, or section" value={query} role="combobox"
        aria-label="Search by name, grave ID, or section" aria-autocomplete="list"
        aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && highlighted >= 0 && highlighted < items.length ? `${listId}-${highlighted}` : undefined}
        onChange={event => { onQueryChange(event.target.value); onOpen(); }}
        onFocus={onOpen} onKeyDown={handleKeyDown} />
    </label>
    {query && <button type="button" className="visitor-search-clear" aria-label="Clear search"
      onClick={() => { onQueryChange(''); onOpen(); input.current?.focus(); }}><VisitorMapIcon name="close" /></button>}
    <button type="button" className="visitor-search-action" aria-label="Search cemetery records" title="Search"
      onClick={() => { onOpen(); input.current?.focus(); }}><VisitorMapIcon name="search" /></button>
    {open && <div className="visitor-search-dropdown">
      <div className="visitor-search-heading">
        <span>{hasQuery ? 'Matching records' : recent.length ? 'Recent searches' : 'Search the cemeteries'}</span>
        {!hasQuery && recent.length > 0 && <button type="button" onClick={onClearRecent}>Clear history</button>}
        {hasQuery && items.length > 0 && <span className="visitor-search-count">{items.length} shown</span>}
      </div>
      <div className="visitor-search-results" id={listId} role="listbox" aria-label={hasQuery ? 'Matching grave records' : 'Recent grave searches'} aria-busy={loading}>
        {items.map((record, index) => <div className="visitor-search-row" key={`${record._isCol ? 'niche' : 'grave'}-${record.id}-${index}`} role="presentation">
          <button type="button" role="option" id={`${listId}-${index}`} aria-selected={highlighted === index}
            className={`visitor-search-result${highlighted === index ? ' is-highlighted' : ''}`}
            onMouseEnter={() => setHighlighted(index)} onClick={() => select(record)}>
            <span className="visitor-result-icon"><VisitorMapIcon name={hasQuery ? 'pin' : 'clock'} /></span>
            <span className="visitor-result-text"><strong>{resultName(record)}</strong><small>{[record.grave_id || record.id, record.location || record.section_name || record.section].filter(Boolean).join(' · ')}</small></span>
            {hasQuery && statusLabels[record.status] ? <span className={`visitor-result-status status-${record.status}`}>{statusLabels[record.status]}</span> : <VisitorMapIcon name="arrow" width="16" height="16" />}
          </button>
          {!hasQuery && <button type="button" className="visitor-recent-remove" aria-label={`Remove ${resultName(record)} from recent searches`} onClick={event => onRemoveRecent(event, record)}><VisitorMapIcon name="close" width="16" height="16" /></button>}
        </div>)}
      </div>
      {!items.length && <div className="visitor-search-empty" role="status">
        <VisitorMapIcon name="search" />
        <strong>{loading ? 'Loading cemetery records…' : hasQuery ? 'No matching records yet' : 'A name is a good place to start.'}</strong>
        <p>{hasQuery ? 'Try another spelling, a grave ID, or a section name.' : 'Find a grave across Old and New Public Cemetery.'}</p>
      </div>}
      {items.length > 0 && <p className="visitor-search-footer">Select a record to view its location on the map.</p>}
    </div>}
  </div>;
}
