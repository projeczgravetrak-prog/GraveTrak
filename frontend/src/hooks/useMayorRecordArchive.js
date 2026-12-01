import { useCallback, useEffect, useRef, useState } from 'react';
import { archiveMayorRecords, fetchMayorRecordArchives, restoreMayorRecord } from '../api.js';
import { getAuthToken } from '../utils/shared/authSession.js';

export default function useMayorRecordArchive(enabled) {
  const token = enabled ? getAuthToken() : null;
  const current = useRef(token), version = useRef(0), lock = useRef(false);
  current.current = token;
  const [state, setState] = useState({ token: null, rows: [], loading: true, error: '' });
  const [revision, setRevision] = useState(0), [busy, setBusy] = useState(false);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending || lock.current || document.hidden || controller.signal.aborted) return;
      pending = true;
      const requestVersion = ++version.current;
      try {
        const rows = await fetchMayorRecordArchives(controller.signal);
        if (!Array.isArray(rows)) throw new Error('Unexpected archive response.');
        if (!controller.signal.aborted && current.current === token && requestVersion === version.current)
          setState({ token, rows, loading: false, error: '' });
      } catch (error) {
        if (!controller.signal.aborted && current.current === token && requestVersion === version.current)
          setState(previous => ({ token, rows: previous.token === token ? previous.rows : [], loading: false, error: error.message }));
      } finally { pending = false; }
    };
    load();
    const timer = setInterval(load, 15000);
    document.addEventListener('visibilitychange', load);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, [token, revision]);
  const mutate = async action => {
    if (!token || current.current !== token) throw new Error('Sign in to the Mayor’s Office to manage archives.');
    if (lock.current) throw new Error('Please wait for the current archive action.');
    lock.current = true; setBusy(true); version.current++;
    try {
      const result = await action();
      if (current.current === token) setState(previous => {
        const rows = previous.token === token ? previous.rows : [];
        const changed = Array.isArray(result) ? result : [result];
        const ids = new Set(changed.map(row => row.id));
        return { token, loading: false, error: '', rows: [...changed.filter(row => !row.restored_at), ...rows.filter(row => !ids.has(row.id))] };
      });
      return result;
    } finally { lock.current = false; setBusy(false); }
  };
  return {
    rows: state.token === token && token ? state.rows : [],
    loading: Boolean(token) && (state.token !== token || state.loading),
    error: state.token === token ? state.error : '', busy, refresh,
    archive: (kind, ids, reason = '') => mutate(() => archiveMayorRecords(kind, ids, reason)),
    restore: id => mutate(() => restoreMayorRecord(id)),
  };
}
