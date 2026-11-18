import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as analytics from './staffAnalytics.js';
import { SLOT_STATUSES } from './staffDashboard.js';
import { inventoryStatusLabel } from '../shared/inventory/inventoryStatus.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/cemetery/StaffAnalytics.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const byClass = name => node => node.props.className?.split(' ').includes(name);
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);

function fixture(name, props) {
  let cursor, tree;
  const state = [], module = { exports: {} };
  vm.runInNewContext(`${compiled}\nmodule.exports.charts = { DeceasedAgeAnalytics, BurialActivity, FloorCapacity, AvailableSections };`, { module, exports: module.exports, require: name => {
    if (name === 'react') return { ...React, useMemo: fn => fn(), useId: () => 'staff-chart', useState(initial) { const i = cursor++; if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial; return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; } };
    if (name.endsWith('staffAnalytics.js')) return { ...analytics,
      staffBurialActivity: (records, cemetery, months) => analytics.staffBurialActivity(records, cemetery, months, new Date('2026-11-11T00:00:00Z')),
      staffAgeAnalyticsYears: (records, cemetery) => analytics.staffAgeAnalyticsYears(records, cemetery, new Date('2026-11-11T00:00:00Z')),
      staffDeceasedAgeDistribution: (records, cemetery, filters) => analytics.staffDeceasedAgeDistribution(records, cemetery, filters, new Date('2026-11-11T00:00:00Z')),
    };
    if (name.endsWith('staffDashboard.js')) return { SLOT_STATUSES };
    if (name.endsWith('inventoryStatus.js')) return { inventoryStatusLabel };
    if (name.endsWith('.css')) return {};
    return require(name);
  } });
  const render = () => { cursor = 0; tree = module.exports.charts[name](props); return tree; };
  const find = predicate => nodes(tree).find(predicate);
  render();
  return { props, render, find, nodes: () => nodes(tree), html: () => renderToStaticMarkup(tree), click(predicate) { find(predicate).props.onClick(); render(); } };
}

test('activity chart changes periods, inspects months, and opens the real burial records action', () => {
  let opened = 0;
  const f = fixture('BurialActivity', { cemetery: 'old', records: [{ id: 1, verification: 'confirmed', actual_burial_date: '2026-10-03', cemetery: 'old' }], loading: false, error: '', onBurials: () => opened++ });
  assert.equal(f.nodes().filter(node => node.props['aria-pressed'] != null).length, 8); // 2 periods + 6 months.
  assert.match(f.html(), /month is incomplete/);
  f.click(node => node.type === 'button' && textOf(node) === 'Last 12 months');
  assert.equal(f.nodes().filter(node => node.props['aria-pressed'] != null).length, 14);
  const months = f.find(byClass('sa-month-picker')).props.children;
  months.find(button => button.props.children[0].props.children[0] === 'Oct 2026').props.onClick(); f.render();
  const selected = f.find(byClass('sa-activity-summary')).props.children[1];
  assert.match(renderToStaticMarkup(selected), /Oct 2026/); assert.match(renderToStaticMarkup(selected), /1 confirmed/);
  f.click(byClass('sd-text-action')); assert.equal(opened, 1);
  assert.doesNotMatch(f.html(), /NaN|Infinity/);
});

test('deceased age line chart updates counts for sex, quarter, month, year and cemetery filters', () => {
  const f = fixture('DeceasedAgeAnalytics', { cemetery: 'old', loading: false, error: '', records: [
    { id: 1, cemetery: 'old', verification: 'confirmed', actual_burial_date: '2026-04-03', deceased_age: 45, deceased_gender: 'F' },
    { id: 2, cemetery: 'old', verification: 'confirmed', actual_burial_date: '2026-11-03', deceased_age: 25, deceased_gender: 'M' },
    { id: 3, cemetery: 'old', verification: 'confirmed', actual_burial_date: '2025-11-03', deceased_age: 95, deceased_gender: 'F' },
  ] });
  const change = (suffix, value) => { f.find(node => node.type === 'select' && node.props.id.endsWith(suffix)).props.onChange({ target: { value } }); f.render(); };
  const total = () => textOf(f.find(byClass('sa-age-summary')).props.children[0].props.children[0]);
  assert.equal(total(), '2'); assert.ok(f.find(byClass('sa-age-chart')));
  f.click(node => node.type === 'button' && node.props.children === 'Quarterly');
  assert.equal(total(), '1'); change('-age-quarter', '2'); assert.equal(total(), '1');
  change('-age-sex', 'M'); assert.equal(total(), '0'); assert.match(f.html(), /No confirmed burials match/);
  change('-age-sex', 'F'); assert.equal(total(), '1');
  f.click(node => node.type === 'button' && node.props.children === 'Monthly');
  assert.equal(total(), '0'); change('-age-month', '4'); assert.equal(total(), '1');
  f.click(node => node.type === 'button' && node.props.children === 'Yearly');
  change('-age-year', '2025'); assert.equal(total(), '1');
  assert.match(f.html(), /90\+ years/);
  const groups = f.find(byClass('sa-age-picker')).props.children;
  groups[0].props.onClick(); f.render(); assert.match(textOf(f.find(byClass('sa-age-detail'))), /0.*9 years0 deceased/);
  f.props.cemetery = 'new'; f.render(); assert.equal(total(), '0');
  assert.doesNotMatch(f.html(), /NaN|Infinity/);
});

test('deceased age loading, errors, and missing ages have explicit states and a working retry', () => {
  let retries = 0;
  const f = fixture('DeceasedAgeAnalytics', { cemetery: 'old', records: [], loading: true, error: '', onRetry: () => retries++ });
  assert.match(f.html(), /Loading deceased age analytics/); assert.equal(f.find(byClass('sa-age-summary')), undefined);
  f.props.loading = false; f.props.error = 'Records unavailable'; f.render();
  assert.match(f.html(), /Records unavailable/); assert.equal(f.find(byClass('sa-age-chart')), undefined);
  f.click(node => node.type === 'button' && node.props.children === 'Retry loading'); assert.equal(retries, 1);
  f.props.error = ''; f.props.records = [{ id: 1, cemetery: 'old', verification: 'confirmed', actual_burial_date: '2026-11-03', deceased_age: null }]; f.render();
  assert.match(f.html(), /No valid ages recorded/); assert.match(f.html(), /1 matching burial has no valid age/);
  assert.equal(f.find(byClass('sa-age-chart')), undefined); assert.doesNotMatch(f.html(), /NaN|Infinity/);
});

test('age chart renders distinct sex lines, a legend and selected-group breakdown, then filters a single line', () => {
  const f = fixture('DeceasedAgeAnalytics', { cemetery: 'old', loading: false, error: '', records:
    [['M', 25], ['F', 45], ['O', 65], [null, 85]].map(([sex, age], index) => ({
      id: index + 1, cemetery: 'old', verification: 'confirmed', actual_burial_date: '2026-11-03', deceased_age: age, deceased_gender: sex,
    })),
  });
  const lines = () => f.nodes().filter(byClass('sa-age-series'));
  assert.deepEqual(lines().map(line => line.props['data-sex']), ['M', 'F', 'O', 'unknown']);
  const polylines = f.nodes().filter(node => node.type === 'polyline');
  assert.equal(new Set(polylines.map(line => line.props.points)).size, 4);
  assert.equal(new Set(polylines.map(line => line.props.style.stroke)).size, 4);
  assert.ok(polylines.some(line => line.props.style.strokeDasharray));
  assert.match(textOf(f.find(byClass('sa-age-legend'))), /Male1Female1Other1Not recorded1/);
  f.find(byClass('sa-age-picker')).props.children[4].props.onClick(); f.render();
  assert.match(textOf(f.find(byClass('sa-age-breakdown'))), /Male0Female1Other0Not recorded0/);
  f.find(node => node.type === 'select' && node.props.id.endsWith('-age-sex')).props.onChange({ target: { value: 'F' } }); f.render();
  assert.deepEqual(lines().map(line => line.props['data-sex']), ['F']);
  assert.equal(textOf(f.find(byClass('sa-age-legend'))), 'Female1');
  assert.doesNotMatch(f.html(), /NaN|Infinity/);
});

test('failed and loading activity does not present a successful zero; retry remains available', () => {
  let retries = 0;
  const f = fixture('BurialActivity', { cemetery: 'new', records: [], loading: true, error: '', onRetry: () => retries++ });
  assert.match(f.html(), /Loading confirmed burial activity/); assert.equal(f.find(byClass('sa-trend-chart')), undefined);
  f.props.loading = false; f.props.error = 'Records unavailable'; f.render();
  assert.match(f.html(), /Records unavailable/); assert.equal(f.find(byClass('sa-activity-summary')), undefined);
  f.click(node => node.type === 'button' && node.props.children === 'Retry loading'); assert.equal(retries, 1);
  f.props.error = ''; f.render();
  assert.match(f.html(), /No dated confirmed burials in this period/); assert.doesNotMatch(f.html(), /NaN|Infinity/);
});

test('floor chart selects custom floors, uses assigned wording and handles inventory failure', () => {
  const f = fixture('FloorCapacity', { cemetery: 'old', ready: true, error: '', slots: [
    { cemeteryMap: 'old', floor: 1, status: 'available' },
    { cemeteryMap: 'old', floor: 6, status: 'reserved' },
  ] });
  const floors = f.nodes().filter(byClass('sa-floor-column'));
  assert.equal(floors.length, 2); floors[1].props.onClick(); f.render();
  assert.equal(f.find(byClass('sa-floor-detail')).props.children[0].props.children, 'Floor 6');
  assert.match(f.html(), /Awaiting burial/); assert.doesNotMatch(f.html(), /NaN|Infinity|Floor 2/);
  f.props.ready = false; f.props.error = 'Niches unavailable'; f.render();
  assert.match(f.html(), /Niches unavailable/); assert.equal(f.find(byClass('sa-floor-chart')), undefined);
});

test('availability bars open the selected section in the selected cemetery and show a real empty state', () => {
  const opened = [];
  const f = fixture('AvailableSections', { cemetery: 'new', ready: true, error: '', onSection: (...args) => opened.push(args), slots: [
    { cemeteryMap: 'new', section: 'Section A', status: 'available' },
    { cemeteryMap: 'old', section: 'Other section', status: 'available' },
  ] });
  f.click(node => node.type === 'button'); assert.deepEqual(opened, [['Section A', 'new']]);
  assert.doesNotMatch(f.html(), /Other section/);
  f.props.slots = []; f.render();
  assert.match(f.html(), /No available niches recorded/); assert.equal(f.find(byClass('sa-available-chart')), undefined);
});
