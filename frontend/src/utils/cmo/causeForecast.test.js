import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { watchCauseAnalytics } from './causeAnalyticsUpdates.js';
import { forecastChartData, forecastCount, validateForecastResponse } from './causeForecast.js';

test('chart preserves actual and predicted counts and places boundary between them', () => {
  const plot = forecastChartData({ historical: [{ period: '2025', value: 3 }, { period: '2026', value: 4 }], forecast: [{ period: '2027', value: 5.5 }] });
  assert.equal(plot.rows.length, 3);
  assert.equal(plot.rows[0].predicted, false);
  assert.equal(plot.rows[2].predicted, true);
  assert.ok(plot.transition > plot.x(1) && plot.transition < plot.x(2));
  assert.ok(plot.forecastPath.startsWith(`M${plot.x(1)},${plot.y(4)}`));
  assert.equal(forecastCount(null), '\u2014');
  assert.equal(forecastCount(0), '0');
});

test('empty chart data stays finite and no fabricated points are inserted', () => {
  const plot = forecastChartData({});
  assert.deepEqual(plot.rows, []);
  assert.equal(plot.actualPath, '');
  assert.equal(plot.forecastPath, '');
  assert.equal(plot.transition, null);
  assert.ok(Number.isFinite(plot.y(0)));
});

test('forecast chart builds shaded 80 and 95 percent interval bands', () => {
  const plot = forecastChartData({
    historical: [{ period: '2025-12', value: 10 }],
    forecast: [{ period: '2026-01', value: 12, lower_80: 9, upper_80: 15, lower_95: 7, upper_95: 18 }],
  });
  assert.ok(plot.interval80Path.endsWith('Z'));
  assert.ok(plot.interval95Path.endsWith('Z'));
  assert.ok(plot.maximum >= 18);
});

test('API response guards reject malformed data and retain explicit insufficient-data results', () => {
  assert.throws(() => validateForecastResponse({}), /Unexpected/);
  const result = { history: {}, options: { causes: [] }, supported_horizons: [], forecast: [], status: 'insufficient_data' };
  assert.equal(validateForecastResponse(result), result);
  const ready = { ...result, status: 'ok', model: { key: 'naive' }, prediction_intervals: { available: true },
    forecast: [{ value: 4, lower_80: 2, upper_80: 6, lower_95: 1, upper_95: 8 }] };
  assert.equal(validateForecastResponse(ready), ready);
  assert.throws(() => validateForecastResponse({ ...ready, forecast: [{ ...ready.forecast[0], lower_95: 5 }] }), /interval data/);
});

const source = readFileSync(new URL('../../components/admin/mayor/CauseOfDeathPredictiveAnalytics.jsx', import.meta.url), 'utf8');
const effectStart = source.indexOf('  useEffect(() => {', source.indexOf('export default function'));
const effect = source.slice(effectStart, source.indexOf('\n  const causes =', effectStart));
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
function loadingFixture(active = true) {
  const requests = [], state = {}, target = new EventTarget(), page = new EventTarget();
  page.visibilityState = 'visible'; let dispose;
  vm.runInNewContext(effect, { active, cause: '', horizon: 1, reload: 0, refreshKey: 0,
    useEffect: callback => { dispose = callback(); },
    fetchCauseOfDeathForecast: (filters, signal) => new Promise((resolve, reject) => requests.push({ filters, signal, resolve, reject })),
    watchCauseAnalytics: callbacks => watchCauseAnalytics(callbacks, { target, page, schedule: () => 1, cancel: () => {} }),
    validateForecastResponse, setLoading: value => state.loading = value, setData: value => state.data = value,
    setError: value => state.error = value, setStale: value => state.stale = value, setOptions: value => state.options = value,
  });
  return { state, requests, target, dispose: () => dispose?.() };
}

test('actual predictive loading effect reports failures, handles insufficient data, and ignores disposed reads', async () => {
  const f = loadingFixture();
  assert.equal(f.state.loading, true); assert.equal(f.state.data, null);
  assert.equal(f.requests[0].filters.cause, '');
  assert.equal(f.requests[0].filters.horizon, 1);
  assert.equal(Object.hasOwn(f.requests[0].filters, 'demo'), false);
  f.requests[0].reject(Error('Unavailable')); await flush();
  assert.equal(f.state.loading, false); assert.equal(f.state.error, 'Unavailable');
  f.dispose();
  const late = loadingFixture(); late.dispose();
  assert.equal(late.requests[0].signal.aborted, true);
  late.requests[0].resolve({ status: 'ok' }); await flush(); assert.equal(late.state.data, null);
  assert.equal(loadingFixture(false).requests.length, 0);
});

test('actual predictive effect retains last data on background failure and rejects malformed responses', async () => {
  const f = loadingFixture(), data = { history: {}, options: { causes: [] }, supported_horizons: [], forecast: [], status: 'insufficient_data' };
  f.requests[0].resolve(data); await flush(); assert.equal(f.state.data, data);
  f.target.dispatchEvent(new Event('focus'));
  f.requests[1].reject(Error('Offline')); await flush();
  assert.equal(f.state.data, data); assert.equal(f.state.stale, 'Offline'); f.dispose();
  const invalid = loadingFixture(); invalid.requests[0].resolve({}); await flush();
  assert.match(invalid.state.error, /Unexpected forecast/); assert.equal(invalid.state.data, null); invalid.dispose();
});

test('predictive UI retains loading, retry, stale-data, unsupported-period and ethical states', async () => {
  const source = await readFile(new URL('../../components/admin/mayor/CauseOfDeathPredictiveAnalytics.jsx', import.meta.url), 'utf8');
  for (const text of ['Loading predictive analytics', 'Retry forecasts', 'Forecast update failed', 'Insufficient historical data', 'Model validation', 'Estimated applications in first forecast', 'SYNTHETIC DEMO SCENARIO - NOT REAL CEMETERY DATA', 'not citywide mortality or individual risk', 'insufficient history', 'MASE', 'lower_95']) assert.ok(source.includes(text), text);
  assert.doesNotMatch(source, /Model comparison|Selected forecasting model/);
  assert.ok(source.includes('watchCauseAnalytics'));
  assert.ok(source.includes('validateForecastResponse(result)'));
  assert.ok(source.includes('disabled={!data?.supported_horizons.length}'));
});
