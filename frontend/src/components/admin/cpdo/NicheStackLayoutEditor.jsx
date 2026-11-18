import { useEffect, useState } from 'react';
import { fetchNicheStackLayout, saveNicheStackLayout } from '../../../api.js';

export default function NicheStackLayoutEditor({ anchor, busy, onBusy, onSaved }) {
  const [layout, setLayout] = useState(null);
  const [counts, setCounts] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLayout(null); setError(''); setNotice('');
    fetchNicheStackLayout(anchor.id, controller.signal).then(result => {
      if (!controller.signal.aborted) { setLayout(result); setCounts(result.slots_per_floor); }
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [anchor.id, reload]);
  async function save(event) {
    event.preventDefault(); if (busy || !layout) return;
    onBusy(true); setError(''); setNotice('');
    try {
      const result = await saveNicheStackLayout(anchor.id, { floors: counts.length, slots_per_floor: counts, expected_version: layout.version });
      setLayout(result); setCounts(result.slots_per_floor); onSaved(result.slots);
      setNotice('Plot layout saved. Other plots and the section default were kept.');
    } catch (err) { setError(err.message); }
    finally { onBusy(false); }
  }
  return <section className="cpdo-stack-layout" aria-label="Individual plot layout">
    <h3>Plot / Stack C{anchor.col} layout</h3>
    <p>{anchor.sectionName} / {anchor.cemeteryCode === 'new' ? 'New' : 'Old'} Cemetery</p>
    <p className="cpdo-unit-help">Set floors for this plot and 1 or 2 separate slots per floor. Existing records stay in Slot A; a new Slot B starts available. Slots with burial or maintenance records cannot be removed.</p>
    {layout ? <form onSubmit={save}>
      <label>Floors in this plot<select aria-label="Floors in this plot" disabled={busy} value={counts.length} onChange={event => setCounts(current => Array.from({ length: Number(event.target.value) }, (_, i) => current[i] || 1))}>{Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>
      <div className="cpdo-stack-floors">{counts.map((count, i) => <label key={i}>Floor {i + 1}<select aria-label={`Slots on floor ${i + 1}`} disabled={busy} value={count} onChange={event => setCounts(current => current.map((n, j) => j === i ? Number(event.target.value) : n))}><option value="1">1 slot (A)</option><option value="2">2 slots (A + B)</option></select></label>)}</div>
      <p role="status">{counts.length} floors / {counts.reduce((sum, n) => sum + n, 0)} individual slots in this plot</p>
      <div className="cpdo-stack-layout-actions"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save Plot Layout'}</button><button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setReload(n => n + 1)}>Reload layout</button></div>
    </form> : !error && <p role="status">Loading plot layout...</p>}
    {error && <div role="alert" className="cpdo-unit-error">{error}<button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setReload(n => n + 1)}>Reload layout</button></div>}
    {notice && <p role="status" className="cpdo-unit-notice">{notice}</p>}
  </section>;
}
