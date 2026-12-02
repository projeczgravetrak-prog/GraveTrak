import { useCallback, useEffect, useState } from 'react';
import { fetchMaintenanceRequests, fetchMaintenanceUpdates, readMaintenanceUpdates } from '../api.js';

export default function useMaintenanceRequests(active) {
  const [rows, setRows] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async signal => {
    if (!active) return;
    try {
      const [reports, notices] = await Promise.all([fetchMaintenanceRequests(signal), fetchMaintenanceUpdates(signal)]);
      if (signal?.aborted) return;
      setRows(reports); setUpdates(notices); setError('');
    } catch (e) { if (!signal?.aborted) setError(e.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [active]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let pending = false;
    const poll = async () => {
      if (pending || document.hidden || controller.signal.aborted) return;
      pending = true;
      try { await refresh(controller.signal); } finally { pending = false; }
    };
    setLoading(true);
    poll();
    const timer = setInterval(poll, 30000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      controller.abort(); clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [active, refresh]);
  const markRead = async id => {
    const ids = updates.filter(notice => notice.report_id === id).map(notice => notice.id);
    if (ids.length) { await readMaintenanceUpdates(ids); setUpdates(current => current.filter(item => !ids.includes(item.id))); }
  };
  return { rows, updates, error, loading, refresh, markRead };
}
