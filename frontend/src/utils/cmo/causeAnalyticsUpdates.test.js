import test from 'node:test';
import assert from 'node:assert/strict';
import { announceCauseAnalyticsMutation, watchCauseAnalytics, CAUSE_ANALYTICS_SIGNAL } from './causeAnalyticsUpdates.js';

const flush = async () => { for (let index = 0; index < 10; index++) await Promise.resolve(); };
function fixture() {
  const requests = [], timers = new Map(), events = [], target = new EventTarget(), page = new EventTarget();
  page.visibilityState = 'visible';
  let sequence = 0, data;
  const dispose = watchCauseAnalytics({
    load: signal => new Promise((resolve, reject) => requests.push({ resolve, reject, signal })),
    onStart: background => events.push(['start', background]),
    onData: value => { data = value; events.push(['data', value]); },
    onError: (error, background) => events.push(['error', error.message, background]),
    onSettled: background => events.push(['settled', background]),
  }, { target, page, schedule: (callback, delay) => { timers.set(++sequence, { callback, delay }); return sequence; }, cancel: id => timers.delete(id) });
  return { requests, timers, events, target, page, dispose, data: () => data };
}

test('updates poll every 15 seconds after completion without clearing existing background data', async () => {
  const f = fixture();
  assert.equal(f.requests.length, 1); assert.equal(f.timers.size, 0);
  f.requests[0].resolve({ total: 1 }); await flush();
  const timer = [...f.timers.values()][0]; assert.equal(timer.delay, 15000);
  timer.callback(); assert.equal(f.requests.length, 2);
  assert.deepEqual(f.data(), { total: 1 });
  assert.deepEqual(f.events.at(-1), ['start', true]);
  f.requests[1].resolve({ total: 2 }); await flush();
  assert.deepEqual(f.data(), { total: 2 }); f.dispose();
});

test('data-change events refresh immediately and coalesce changes received during an in-flight read', async () => {
  const f = fixture(); f.requests[0].resolve(1); await flush();
  f.target.dispatchEvent(new Event(CAUSE_ANALYTICS_SIGNAL));
  assert.equal(f.requests.length, 2);
  f.target.dispatchEvent(new Event(CAUSE_ANALYTICS_SIGNAL)); f.target.dispatchEvent(new Event('focus'));
  assert.equal(f.requests.length, 2);
  f.requests[1].resolve(2); await flush();
  assert.equal(f.requests.length, 3);
  f.requests[2].resolve(3); await flush();
  assert.equal(f.data(), 3); f.dispose();
});

test('disposing the dashboard aborts an old request and prevents late results and timers', async () => {
  const f = fixture(); f.dispose();
  assert.equal(f.requests[0].signal.aborted, true);
  f.requests[0].resolve('stale'); await flush();
  f.target.dispatchEvent(new Event('focus'));
  assert.equal(f.data(), undefined); assert.equal(f.requests.length, 1); assert.equal(f.timers.size, 0);
});

test('hidden browser pages stop polling and refresh when visible again', async () => {
  const f = fixture(); f.requests[0].resolve(1); await flush();
  f.page.visibilityState = 'hidden'; f.page.dispatchEvent(new Event('visibilitychange'));
  f.target.dispatchEvent(new Event(CAUSE_ANALYTICS_SIGNAL));
  assert.equal(f.requests.length, 1); assert.equal(f.timers.size, 0);
  f.page.visibilityState = 'visible'; f.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.requests.length, 2); f.dispose();
});

test('a background failure preserves the last result and schedules recovery', async () => {
  const f = fixture(); f.requests[0].resolve({ total: 5 }); await flush();
  f.target.dispatchEvent(new Event('focus'));
  f.requests[1].reject(new Error('Offline')); await flush();
  assert.deepEqual(f.data(), { total: 5 });
  assert.ok(f.events.some(event => event[0] === 'error' && event[1] === 'Offline' && event[2]));
  assert.equal(f.timers.size, 1); f.dispose();
});

test('cross-tab invalidation responds only to the analytics signal', async () => {
  const f = fixture(); f.requests[0].resolve(1); await flush();
  const unrelated = new Event('storage'); unrelated.key = 'authToken'; f.target.dispatchEvent(unrelated);
  assert.equal(f.requests.length, 1);
  const changed = new Event('storage'); changed.key = CAUSE_ANALYTICS_SIGNAL; f.target.dispatchEvent(changed);
  assert.equal(f.requests.length, 2); f.dispose();
});

test('only application/document mutations announce updates and signals contain no record data', () => {
  const previousWindow = globalThis.window, previousStorage = globalThis.localStorage;
  const target = new EventTarget(), stored = new Map([['authToken', 'unchanged']]);
  let signals = 0; target.addEventListener(CAUSE_ANALYTICS_SIGNAL, () => signals++);
  globalThis.window = target; globalThis.localStorage = { setItem: (key, value) => stored.set(key, value) };
  try {
    announceCauseAnalyticsMutation('/burial-applications/cause-of-death-analytics/');
    announceCauseAnalyticsMutation('/burial-documents/123/confirm-cause-of-death/', 'POST');
    announceCauseAnalyticsMutation('/profile/', 'POST');
    announceCauseAnalyticsMutation('/burial-applications/123/approve-and-assign/', 'POST');
    assert.equal(signals, 2);
    assert.equal(stored.get('authToken'), 'unchanged');
    assert.ok(stored.get(CAUSE_ANALYTICS_SIGNAL).length < 100);
    assert.doesNotMatch(stored.get(CAUSE_ANALYTICS_SIGNAL), /burial|cause|death|confirmed/);
    globalThis.localStorage = { setItem() { throw Error('Storage blocked'); } };
    assert.doesNotThrow(() => announceCauseAnalyticsMutation('/burial-documents/123/confirm-cause-of-death/', 'POST'));
    assert.equal(signals, 3);
  } finally {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
    if (previousStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = previousStorage;
  }
});
