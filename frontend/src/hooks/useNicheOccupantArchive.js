import { useCallback, useEffect, useState } from 'react';
import { fetchNicheOccupantArchives } from '../api.js';
import { getAuthToken } from '../utils/shared/authSession.js';
import { isNicheInventoryChange } from '../utils/shared/inventory/nicheInventorySync.js';

export default function useNicheOccupantArchive(enabled, visible) {
  const token = enabled ? getAuthToken() : null;
  const [state, setState] = useState({ token: null, rows: [], error: '' });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const rows = await fetchNicheOccupantArchives(controller.signal);
        if (!Array.isArray(rows)) throw new Error('Unable to read the niche archive.');
        if (!controller.signal.aborted) setState({ token, rows, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({ token, rows: [], error: error.message });
        }
      } finally {
        pending = false;
      }
    };
    void load();
    const handleStorage = event => {
      if (isNicheInventoryChange(event)) refresh();
    };
    const timer = visible ? setInterval(() => { if (!document.hidden) void load(); }, 15000) : null;
    window.addEventListener('storage', handleStorage);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('storage', handleStorage);
    };
  }, [token, visible, revision, refresh]);

  const loaded = Boolean(token && state.token === token);
  return {
    rows: loaded ? state.rows : [],
    error: loaded ? state.error : '',
    loading: Boolean(token && !loaded),
    refresh,
  };
}
