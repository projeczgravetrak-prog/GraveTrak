import { useCallback, useEffect, useState } from 'react';
import { fetchMayorApplicationQueue } from '../api.js';

export default function useMayorApplicationQueue(enabled, { stage, query, from, to, order, page }) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const key = JSON.stringify([stage, query, from, to, order, page]);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    let poll;
    let mutationDelay;
    let requesting = false;
    const load = async () => {
      if (requesting || document.hidden || controller.signal.aborted) return;
      requesting = true;
      clearTimeout(poll);
      try {
        const data = await fetchMayorApplicationQueue({
          stage, search: query, order, page, ...(from ? { start: from } : {}), ...(to ? { end: to } : {}),
        }, controller.signal);
        if (!Array.isArray(data.results)) throw new Error('Unexpected application queue response.');
        if (!controller.signal.aborted) setResult({ key, data, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, data: null, error: error.message });
      } finally {
        requesting = false;
        if (!controller.signal.aborted && !document.hidden) poll = setTimeout(load, 15000);
      }
    };
    const onMutation = () => {
      clearTimeout(mutationDelay);
      mutationDelay = setTimeout(refresh, 250);
    };
    poll = setTimeout(load, query ? 180 : 0);
    window.addEventListener('gravetrak:mayor-queue-changed', onMutation);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      clearTimeout(poll);
      clearTimeout(mutationDelay);
      window.removeEventListener('gravetrak:mayor-queue-changed', onMutation);
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, stage, query, from, to, order, page, key, refresh, revision]);

  const current = result?.key === key ? result : null;
  return { data: current?.data, error: current?.error, loading: enabled && !current, refresh };
}
