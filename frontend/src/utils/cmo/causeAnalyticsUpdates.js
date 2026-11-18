// Persist only an invalidation signal. Clinical records stay in the protected API.
export const CAUSE_ANALYTICS_SIGNAL = 'gravetrak_cause_analytics_updated';
export const CAUSE_ANALYTICS_REFRESH_MS = 15000;

export function announceCauseAnalyticsMutation(path, method = 'GET') {
  if (['GET', 'HEAD', 'OPTIONS'].includes(String(method || 'GET').toUpperCase()) || !/^\/burial-(?:applications|documents)(?:\/|\?|$)/.test(path)) return;
  try { globalThis.localStorage?.setItem(CAUSE_ANALYTICS_SIGNAL, `${Date.now()}:${Math.random()}`); } catch { /* A saved mutation must not fail because storage is blocked. */ }
  try { globalThis.window?.dispatchEvent(new Event(CAUSE_ANALYTICS_SIGNAL)); } catch { /* The saved API response remains successful. */ }
}

export function watchCauseAnalytics({ load, onStart, onData, onError, onSettled }, environment = {}) {
  const target = environment.target ?? globalThis.window;
  const page = environment.page ?? globalThis.document;
  const schedule = environment.schedule ?? setTimeout, cancel = environment.cancel ?? clearTimeout;
  let disposed = false, pending = false, timer, controller;
  const visible = () => page?.visibilityState !== 'hidden';
  const next = () => {
    cancel(timer);
    if (!disposed && visible()) timer = schedule(() => refresh(true), CAUSE_ANALYTICS_REFRESH_MS);
  };
  async function refresh(background) {
    if (disposed || (background && !visible())) return;
    if (controller) { pending = true; return; }
    cancel(timer);
    const request = new AbortController(); controller = request;
    onStart(background);
    try {
      const result = await load(request.signal);
      if (!disposed && !request.signal.aborted) onData(result, background);
    } catch (failure) {
      if (!disposed && !request.signal.aborted) onError(failure, background);
    } finally {
      if (controller === request) controller = null;
      if (!disposed) {
        onSettled(background);
        if (pending) { pending = false; void refresh(true); } else next();
      }
    }
  }
  const update = () => { void refresh(true); };
  const storage = event => { if (event.key === CAUSE_ANALYTICS_SIGNAL) update(); };
  const visibility = () => { if (visible()) update(); else cancel(timer); };
  target?.addEventListener('focus', update);
  target?.addEventListener(CAUSE_ANALYTICS_SIGNAL, update);
  target?.addEventListener('storage', storage);
  page?.addEventListener('visibilitychange', visibility);
  void refresh(false);
  return () => {
    disposed = true; cancel(timer); controller?.abort();
    target?.removeEventListener('focus', update);
    target?.removeEventListener(CAUSE_ANALYTICS_SIGNAL, update);
    target?.removeEventListener('storage', storage);
    page?.removeEventListener('visibilitychange', visibility);
  };
}
