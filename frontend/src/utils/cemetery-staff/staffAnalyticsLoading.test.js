import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../components/admin/legacy/LegacyAdminWorkspace.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('  useEffect(() => {', source.indexOf('const [burialAnalyticsReloadToken'));
const effect = source.slice(start, source.indexOf('\n  const [archivedCancelledApps', start));
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function fixture(overrides = {}) {
  let dispose;
  const requests = [], timers = new Map(), state = {};
  const ctx = { active: true, isMayorRole: false, isStaffRole: true, selectedPanel: 'panel-admin-dash', burialAnalyticsReloadToken: 0, AbortController,
    useEffect: fn => { dispose = fn(); },
    fetchBurialRecords: options => new Promise((resolve, reject) => requests.push({ resolve, reject, options })),
    setConfirmedBurialRecords: value => state.rows = value,
    setBurialRecordsLoading: value => state.loading = value,
    setBurialRecordsError: value => state.error = value,
    setTimeout: (fn, delay) => { timers.set(1, { fn, delay }); return 1; }, clearTimeout: id => timers.delete(id), ...overrides,
  };
  vm.runInNewContext(effect, ctx);
  return { state, requests, timers, dispose: () => dispose?.() };
}

test('dashboard reads burial records once and schedules the next refresh only after completion', async () => {
  const f = fixture(); assert.equal(f.state.loading, true); assert.equal(f.requests.length, 1); assert.equal(f.timers.size, 0);
  f.requests[0].resolve([{ id: 1 }]); await flush();
  assert.equal(f.state.loading, false); assert.equal(f.state.rows.length, 1); assert.equal(f.timers.get(1).delay, 15000);
  f.dispose(); assert.equal(f.timers.size, 0); assert.equal(f.requests[0].options.signal.aborted, true);
});

test('leaving the dashboard aborts reads and a late response cannot update the charts', async () => {
  const f = fixture(); f.dispose(); f.requests[0].resolve([{ id: 1 }]); await flush();
  assert.equal(f.state.rows, undefined); assert.equal(f.timers.size, 0);
  const hidden = fixture({ selectedPanel: 'panel-admin-map' }); assert.equal(hidden.requests.length, 0);
  const inactive = fixture({ active: false }); assert.equal(inactive.requests.length, 0);
});

test('invalid or failed requests produce a visible error rather than an empty successful trend', async () => {
  for (const reject of [false, true]) {
    const f = fixture();
    if (reject) f.requests[0].reject(new Error('Unavailable')); else f.requests[0].resolve({ detail: 'Invalid response' });
    await flush(); assert.match(f.state.error, /could not be loaded/); assert.equal(f.state.loading, false); assert.equal(f.state.rows, undefined);
    f.dispose();
  }
});
