import { useState } from 'react';
import './NicheOccupantArchive.css';

function readPreviousEntries() {
  try {
    const entries = JSON.parse(localStorage.getItem('gravetrak_cleared_records'));
    return Array.isArray(entries) ? entries.filter(entry => entry?.name && entry?.slotId) : [];
  } catch {
    return [];
  }
}

export default function NicheOccupantArchive({ rows, loading, error, refresh, busy, onRestore }) {
  const [previousEntries] = useState(readPreviousEntries);

  return (
    <section className="niche-occupant-archive" aria-label="Archived niche records">
      <div className="niche-occupant-archive-toolbar">
        <h2>Archived niche records</h2>
        <button type="button" className="btn btn-sm btn-ghost" onClick={refresh} disabled={loading || busy}>Refresh</button>
      </div>
      {loading && <p role="status">Loading archived niche records…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && rows.length === 0 && <p>No archived niche records.</p>}
      {rows.length > 0 && (
        <ul>
          {rows.map(record => (
            <li key={record.id}>
              <div>
                <strong>{record.name}</strong>
                <p>{record.cemetery_map === 'new' ? 'New Cemetery' : 'Old Cemetery'} · {record.section} · Floor {record.floor} · Column {record.col}{record.slot_index > 1 && ` · Slot ${record.slot_index}`}</p>
                <p>{record.niche_id} · Archived {new Date(record.archived_at).toLocaleString()}</p>
                {record.reason && <p>{record.reason}</p>}
              </div>
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => onRestore(record)}>Restore</button>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && previousEntries.length > 0 && (
        <details>
          <summary>Previous entries on this device ({previousEntries.length})</summary>
          <p>For reference only. These entries were saved in this browser.</p>
          <ul>
            {previousEntries.map(record => (
              <li key={record.id}>
                <div><strong>{record.name}</strong><p>{record.slotId}</p>{record.note && <p>{record.note}</p>}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
