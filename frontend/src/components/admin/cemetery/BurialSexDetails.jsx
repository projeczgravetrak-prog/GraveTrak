import { useState } from 'react';
import { saveBurialSexDetails } from '../../../api.js';

export default function BurialSexDetails({ record, onSaved, onCancel, onSavingChange }) {
  const [sex, setSex] = useState(record.deceased_gender || '');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!sex || !source.trim()) { setError('Select the verified sex and enter its document or register source.'); return; }
    setBusy(true); onSavingChange?.(true); setError('');
    try {
      const result = await saveBurialSexDetails(record.id, {
        deceased_gender: sex, source: source.trim(), expected_updated_at: record.updated_at,
      });
      await onSaved(result);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); onSavingChange?.(false); }
  }
  return <form onSubmit={submit}>
    <h2>{record.deceased_gender ? 'Update sex details' : 'Complete sex details'}</h2>
    <strong>{record.occupant}</strong><p>{record.location}</p>
    {error && <p role="alert" className="br-error">{error}</p>}
    <label>Verified sex<select required value={sex} onChange={event => setSex(event.target.value)} disabled={busy}>
      <option value="">Select verified sex</option><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option>
    </select></label>
    <label>Verification source / reason<textarea required rows={3} maxLength={3000} value={source} onChange={event => setSource(event.target.value)} disabled={busy} placeholder="For example: cemetery register, page 12, entry 34; verified from death certificate."/></label>
    <p className="br-help">Use the sex stated in the death certificate or cemetery register. The source, staff member, and save time are recorded in the history.</p>
    <p className="br-help">Saving updates the sex used in analytics. Burial status and actual burial date stay as recorded.</p>
    <footer><button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save sex details'}</button></footer>
  </form>;
}
