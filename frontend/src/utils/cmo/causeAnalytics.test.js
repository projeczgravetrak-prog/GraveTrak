import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as analytics from './causeAnalytics.js';
import * as mayorAnalytics from '../shared/analytics/mayorAnalytics.js';
import * as updates from './causeAnalyticsUpdates.js';

const require = createRequire(import.meta.url);
function compile(file, dependencies = {}) {
  const module = { exports: {} };
  const code = transformSync(readFileSync(new URL(file, import.meta.url), 'utf8'), { loader: 'jsx', jsx: 'automatic', format: 'cjs' }).code;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name.endsWith('.css')) return {};
    const key = Object.keys(dependencies).find(key => name.endsWith(key));
    return key ? dependencies[key] : require(name);
  } });
  return module.exports;
}
const trends = compile('../../components/admin/mayor/MayorTrends.jsx', {
  'mayorAnalytics.js': mayorAnalytics,
  'inventoryStatus.js': { ASSIGNED_STATUS_LABEL: 'Assigned' },
});
const components = compile('../../components/admin/mayor/CauseOfDeathAnalytics.jsx', {
  'api.js': {}, 'causeAnalytics.js': analytics, 'causeAnalyticsUpdates.js': updates, 'MayorTrends.jsx': trends,
  'CauseOfDeathPredictiveAnalytics.jsx': { default: () => null },
});

function fixture(total = 4) {
  const series = total ? [{ key: 'example condition', label: 'EXAMPLE CONDITION', count: total, percentage: 100 }] : [];
  return {
    filters: { start_date: '2026-01-01', end_date: '2026-03-15', cause: '', sex: 'all', age_group: 'all' },
    summary: { chart_records: total, distinct_causes: total ? 1 : 0, cohort_records: total + 3,
      confirmed: total, for_confirmation: 1, not_recorded: 2, coverage_percentage: total ? 57.1 : 0, missing_age: 1, missing_sex: 1 },
    options: { sexes: [{ key: 'M', label: 'Male' }, { key: 'F', label: 'Female' }, { key: 'unknown', label: 'Not recorded' }] },
    trend: { series, other_records: 0, rows: [
      { key: '2026-01', label: 'Jan 2026', partial: false, total, values: { 'example condition': total } },
      { key: '2026-02', label: 'Feb 2026', partial: false, total: 0, values: { 'example condition': 0 } },
      { key: '2026-03', label: 'Mar 2026', partial: true, total: 0, values: { 'example condition': 0 } },
    ] },
    top_causes: series, other_cause_records: 0,
    ages: [{ key: '60', label: '60–69', count: total ? total - 1 : 0 }, { key: 'unknown', label: 'Not recorded', count: total ? 1 : 0 }],
    cause_by_sex: series.map(item => ({ ...item, values: { M: total - 2, F: 1, unknown: 1 } })), other_sex_chart_records: 0,
  };
}
const html = data => renderToStaticMarkup(React.createElement(components.CauseAnalyticsContent, { data }));

test('year-to-date dates use Manila and historical years retain their full year', () => {
  assert.deepEqual(analytics.initialCauseFilters(new Date('2025-12-31T16:30:00Z')), {
    start_date: '2026-01-01', end_date: '2026-01-01', cause: '', age_group: 'all', sex: 'all',
  });
  assert.deepEqual(analytics.causeYearRange(2026, '2026-11-16'), { start_date: '2026-01-01', end_date: '2026-11-16' });
  assert.deepEqual(analytics.causeYearRange(2025, '2026-11-16'), { start_date: '2025-01-01', end_date: '2025-12-31' });
});

test('date controls reject impossible, reversed, future and overlong ranges', () => {
  for (const [start_date, end_date] of [['2026-02-30', '2026-03-01'], ['2026-04-01', '2026-03-01'], ['2026-11-01', '2026-11-17'], ['2015-01-01', '2026-01-01']]) {
    assert.ok(analytics.validateCausePeriod({ start_date, end_date }, '2026-11-16'));
  }
  assert.equal(analytics.validateCausePeriod({ start_date: '2025-01-01', end_date: '2026-11-16' }, '2026-11-16'), '');
  assert.equal(analytics.validateCausePeriod({ start_date: '2024-01-01', end_date: '2026-11-16' }, '2026-11-16'), '');
});

test('ten-year shortcut and validation agree on calendar boundaries and leap days', () => {
  assert.deepEqual(analytics.causeTenYearRange('2026-11-16'), { start_date: '2016-11-16', end_date: '2026-11-16' });
  assert.deepEqual(analytics.causeTenYearRange('2024-02-29'), { start_date: '2014-02-28', end_date: '2024-02-29' });
  assert.equal(analytics.validateCausePeriod({ start_date: '2016-11-16', end_date: '2026-11-16' }, '2026-11-16'), '');
  assert.match(analytics.validateCausePeriod({ start_date: '2016-11-15', end_date: '2026-11-16' }, '2026-11-16'), /10 years/);
  assert.equal(analytics.validateCausePeriod({ start_date: '2014-02-28', end_date: '2024-02-29' }, '2026-11-16'), '');
});

function tenYearData() {
  const data = fixture(5);
  data.filters = { ...data.filters, start_date: '2016-01-01', end_date: '2025-12-31' };
  data.trend.rows = Array.from({ length: 120 }, (_, index) => {
    const year = 2016 + Math.floor(index / 12), month = index % 12 + 1;
    const total = index === 0 ? 2 : index === 53 ? 3 : 0;
    return { key: `${year}-${String(month).padStart(2, '0')}`, label: `Month ${month} ${year}`, total, partial: false, values: { 'example condition': total } };
  });
  return data;
}

test('yearly view preserves all monthly counts and marks incomplete years', () => {
  const data = tenYearData(), yearly = analytics.causeTrendData(data.trend, 'yearly');
  assert.equal(yearly.rows.length, 10);
  assert.equal(yearly.rows[0].cause0, 2); assert.equal(yearly.rows[4].cause0, 3);
  assert.equal(yearly.rows.reduce((sum, row) => sum + row.total, 0), 5);
  assert.ok(yearly.rows.every(row => !row.partial));
  data.trend.rows[0].partial = true;
  assert.equal(analytics.causeTrendData(data.trend, 'yearly').rows[0].partial, true);
  assert.equal(analytics.causeTrendData(fixture().trend, 'yearly').rows[0].partial, true);
});

test('a decade defaults to ten readable year points while keeping the full monthly table', () => {
  const rendered = html(tenYearData());
  assert.match(rendered, /Yearly cause-of-death trend/);
  assert.equal((rendered.match(/class="mayor-month-target"/g) || []).length, 10);
  assert.equal((rendered.match(/scope="row"/g) || []).length, 120);
  assert.match(rendered, /Cause-of-death trend interval/);
  assert.doesNotMatch(rendered, /NaN|Infinity/);
});

test('monthly series retain zero counts and partial-period markers without medical inference', () => {
  const data = analytics.causeTrendData(fixture().trend);
  assert.equal(data.series[0].label, 'EXAMPLE CONDITION');
  assert.equal(data.rows[0].cause0, 4);
  assert.equal(data.rows[1].cause0, 0);
  assert.equal(data.rows[2].partial, true);
});

test('charts expose actual counts, confirmation coverage, age groups and monthly table', () => {
  const rendered = html(fixture());
  for (const text of ['Records in charts', 'For confirmation', 'Not recorded', 'Monthly cause-of-death trend',
    'Top causes of death', 'Age at death', 'Cause of death by sex', '60–69', 'View monthly counts', 'All confirmed', '57.1%']) assert.ok(rendered.includes(text), text);
  assert.match(rendered, /aria-label="Jan 2026: EXAMPLE CONDITION 4"/);
  assert.doesNotMatch(rendered, /NaN|Infinity/);
});

test('no confirmed causes produce an explicit empty state even when unconfirmed records exist', () => {
  const rendered = html(fixture(0));
  assert.match(rendered, /No staff-confirmed causes match these filters/);
  assert.match(rendered, /OCR suggestions are not counted/);
  assert.doesNotMatch(rendered, /NaN|Infinity/);
});

test('the sex comparison follows the shared sex filter and preserves unknowns when unfiltered', () => {
  const data = fixture();
  assert.match(html(data), /ca-sex-row"><span>Not recorded/);
  data.filters.sex = 'M';
  const rendered = html(data);
  assert.match(rendered, /ca-sex-row"><span>Male/);
  assert.doesNotMatch(rendered, /ca-sex-row"><span>Female|ca-sex-row"><span>Not recorded/);
});

test('the UI accounts for omitted ranking and trend records rather than silently dropping them', () => {
  const data = fixture();
  data.trend.other_records = 12; data.other_cause_records = 3; data.other_sex_chart_records = 7;
  const rendered = html(data);
  assert.match(rendered, /12 records from other causes are not drawn/);
  assert.match(rendered, /3 records belong to causes outside the top 10/);
  assert.match(rendered, /7 records belong to causes outside the top 5/);
});
