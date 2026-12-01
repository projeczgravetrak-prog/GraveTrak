import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as scheduling from './interviewScheduling.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/mayor/ApplicationsWorkspace.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : node == null ? '' : String(node);
const app = { id: 9, application_id: 'BUR-FIXTURE-9', applicant_name: 'Fixture Applicant', applicant_address: 'Fixture address', deceased_name: 'Fixture Infant', deceased_age: 0, deceased_gender: 'M', submitted_at: '2026-11-13T08:00:00Z', status_display: 'In review' };

function fixture(component = 'default', overrides = {}) {
  const state = [], refs = [], calls = [], module = { exports: {} };
  let cursor, refCursor, tree, effects = [];
  const props = component === 'default' ? { stage: 'pending', counts: { pending: 1, approved: 4, scheduled: 7, completed: 13, transfer: 0, cancelled: 0 }, totalActive: 12, totalFinalized: 13, search: '', filters: { from: '', to: '', order: 'newest' },
    onSearch: value => { calls.push(['search', value]); props.search = value; }, onFilters: value => { calls.push(['filters', value]); props.filters = { ...props.filters, ...value }; }, onStage: value => { calls.push(['stage', value]); props.stage = value; }, onRetry: () => calls.push(['retry']), children: React.createElement('p', {}, 'Saved records'), ...overrides }
    : { application: app, stage: 'pending', dateLabel: value => value || 'Date unavailable', elapsedLabel: () => '2 days', ...overrides };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return {
      useId: () => 'applications-fixture',
      useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = typeof value === 'function' ? value(state[index]) : value]; },
      useRef(initial) { const index = refCursor++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; },
      useEffect(effect) { effects.push(effect); },
    };
    if (name.endsWith('interviewScheduling.js')) return scheduling;
    if (name.endsWith('.css')) return {};
    return require(name);
  } });
  const render = () => { cursor = 0; refCursor = 0; effects = []; tree = module.exports[component](props); effects.forEach(effect => effect()); };
  const find = predicate => nodes(tree).find(predicate);
  render();
  return { props, calls, render, find, nodes: () => nodes(tree), html: () => renderToStaticMarkup(tree),
    click(label) { const button = find(node => node.type === 'button' && textOf(node).startsWith(label)); assert.ok(button, `Missing button: ${label}`); button.props.onClick(); render(); },
  };
}

test('workflow navigation retains six stages, their filtered counts and the independent office totals', () => {
  const f = fixture();
  assert.equal(f.nodes().filter(node => node.type === 'button' && node.props.className?.includes('aw-stage')).length, 6);
  assert.match(f.html(), /Active applications/); assert.match(f.html(), /Finalized applications/);
  for (const [label, key] of [['For scheduling', 'approved'], ['Interview / Assignment', 'scheduled'], ['Finalized', 'completed'], ['Transfer plots', 'transfer'], ['Cancelled / Rejected', 'cancelled'], ['Pending', 'pending']]) {
    f.click(label); assert.equal(f.props.stage, key);
    assert.equal(f.find(node => node.props['aria-current'] === 'page').props.className, 'aw-stage is-active');
  }
  f.props.search = 'Fixture'; f.render(); assert.match(f.html(), /Stage counts follow your search/);
  assert.equal(f.props.totalActive, 12); assert.equal(f.props.totalFinalized, 13);
});

test('search and sort forward filter values, while date toggle preserves already applied dates', () => {
  const f = fixture('default', { search: 'Fixture', filters: { from: '2026-11-01', to: '2026-11-13', order: 'newest' } });
  f.find(node => node.type === 'input' && node.props.type === 'search').props.onChange({ target: { value: 'BUR-9' } });
  f.find(node => node.type === 'select').props.onChange({ target: { value: 'oldest' } });
  f.click('Edit dates'); assert.equal(f.calls.filter(call => call[0] === 'filters').length, 1);
  assert.equal(f.props.filters.from, '2026-11-01');
  f.click('Edit dates'); assert.equal(f.find(node => node.type === 'input' && node.props.type === 'date').props.value, '2026-11-01');
  f.find(node => node.type === 'input' && node.props.type === 'date').props.onChange({ target: { value: '2026-11-02' } }); f.render();
  assert.equal(f.props.filters.from, '2026-11-02'); assert.equal(f.props.search, 'BUR-9'); assert.equal(f.props.filters.order, 'oldest');
  f.click('Clear filters'); assert.equal(f.props.search, ''); assert.equal(f.props.filters.from, ''); assert.equal(f.props.filters.to, '');
});

test('loading and failure states hide stale records and retry delegates to the existing loader', () => {
  const f = fixture('default', { loading: true });
  assert.match(f.html(), /Loading applications/); assert.doesNotMatch(f.html(), /Saved records/);
  f.props.loading = false; f.props.error = 'Connection failed'; f.render();
  assert.match(f.html(), /role="alert"/); assert.doesNotMatch(f.html(), /Saved records/);
  f.click('Try again'); assert.deepEqual(f.calls, [['retry']]);
  f.props.error = ''; f.render(); assert.match(f.html(), /Saved records/);
});

function attachScrollPane(f) {
  const scrolls = [], focused = [];
  const pane = { scrollTop: 600, getBoundingClientRect: () => ({ top: 48 }), scrollTo(value) { scrolls.push(value); this.scrollTop = value.top; } };
  const target = { closest: () => pane, getBoundingClientRect: () => ({ top: 48 + 300 - pane.scrollTop }), querySelector: () => ({ focus: options => focused.push(options) }) };
  f.find(node => node.props.className === 'aw-toolbar').ref.current = target;
  return { pane, scrolls, focused };
}

test('switching stages or pages returns the application pane to its controls without scrolling on initial render', () => {
  const f = fixture(), viewport = attachScrollPane(f);
  f.render(); assert.equal(viewport.scrolls.length, 0);
  f.click('For scheduling'); assert.equal(viewport.scrolls.length, 1); assert.equal(viewport.scrolls[0].top, 288);
  f.props.page = 2; f.render(); assert.equal(viewport.scrolls.length, 2); assert.equal(viewport.scrolls[1].top, 288);
  f.props.search = 'Fixture'; f.render(); assert.equal(viewport.scrolls.length, 2);
  assert.equal(viewport.focused.length, 0);
});

test('the sticky header filter shortcut restores search and focuses it without an extra browser scroll', () => {
  const f = fixture(), viewport = attachScrollPane(f);
  f.click('Search & filters'); assert.equal(viewport.scrolls[0].top, 288); assert.equal(viewport.focused[0].preventScroll, true);
});

test('the compact workflow selector changes the stage and retains its record counts', () => {
  const f = fixture();
  const label = f.find(node => node.props.className === 'aw-stage-switcher');
  const selector = nodes(label).find(node => node.type === 'select');
  assert.equal(selector.props.value, 'pending'); assert.match(renderToStaticMarkup(label), /For scheduling \(4\)/);
  selector.props.onChange({ target: { value: 'scheduled' } }); f.render(); assert.equal(f.props.stage, 'scheduled');
});

test('application cards preserve infant age zero, full identity, selection and explicit review actions', () => {
  const actions = [];
  const f = fixture('ApplicationCard', { onSelect: () => actions.push('select'), selected: false, waiting: 'Submitted today', footer: React.createElement('button', { onClick: () => actions.push('review') }, 'Review Documents') });
  assert.match(f.html(), /0 \/ Male/); assert.match(f.html(), /Fixture Infant/); assert.match(f.html(), /Fixture address/); assert.match(f.html(), /BUR-FIXTURE-9/);
  f.find(node => node.props.type === 'checkbox').props.onChange(); f.click('Review Documents');
  assert.deepEqual(actions, ['select', 'review']);
  assert.equal(f.find(node => node.type === 'article').props.onClick, undefined);
});

test('finalized cards display only saved milestones and do not imply that a burial is already complete', () => {
  const f = fixture('ApplicationCard', { stage: 'completed', application: { ...app, status_display: 'Approved & Assigned', approved_at: '2026-11-15T08:00:00Z' } });
  assert.match(f.html(), /Approved &amp; assigned/i); assert.match(f.html(), /After 2 days/); assert.match(f.html(), /Awaiting confirmation by Cemetery Staff/);
  f.props.application = { ...f.props.application, status: 'completed', completed_at: '2026-11-17T08:00:00Z' }; f.render();
  assert.doesNotMatch(f.html(), /Awaiting confirmation by Cemetery Staff/); assert.match(f.html(), /2026-11-17T08:00:00Z/);
});

test('closure reasons are shown completely and user text is escaped', () => {
  const reason = 'First reason\nSecond line with <script>example</script>';
  const f = fixture('ApplicationCard', { stage: 'cancelled', reason });
  assert.match(f.html(), /First reason\nSecond line/); assert.match(f.html(), /&lt;script&gt;example&lt;\/script&gt;/); assert.doesNotMatch(f.html(), /<script>/);
});

test('bulk selection includes only the visible page and exposes partial selection correctly', () => {
  const selected = [];
  const f = fixture('ApplicationSelectionBar', { records: [{ id: 9 }, { id: 10 }], selected: [9], onChange: value => selected.push([...value]) });
  const checkbox = f.find(node => node.props.type === 'checkbox'), native = {};
  checkbox.ref(native); assert.equal(native.indeterminate, true); assert.equal(checkbox.props.checked, false);
  checkbox.props.onChange({ target: { checked: true } }); checkbox.props.onChange({ target: { checked: false } });
  assert.deepEqual(selected, [[9, 10], []]);
});

test('appointment summaries show saved times in readable Manila format including nested appointment details', () => {
  const f = fixture('ApplicationAppointment', { application: { interview_info: { scheduled_date: '2026-11-14', scheduled_time: '13:05:00', location: 'CMO Room 2' } } });
  assert.match(f.html(), /Nov 14, 2026/); assert.match(f.html(), /1:05 PM/); assert.match(f.html(), /CMO Room 2/);
  f.props.application = { interview_date: '2026-11-14' }; f.render(); assert.match(f.html(), /Time pending/);
});

test('transfer details and review actions retain request identity, location and complete message', () => {
  const calls = [];
  const f = fixture('ApplicationTransferCard', { request: { id: 1234567, appId: 'BUR-TRANSFER-9', user: 'Fixture Applicant', deceased: 'Fixture Deceased', date: 'Nov 13, 2026', currentLocation: 'Section A', message: 'TRANSFER PLOT REQUEST\nPlease review this location change.', resolved: false }, footer: React.createElement('button', { onClick: () => calls.push('review') }, 'Review & reply') });
  assert.match(f.html(), /Section A/); assert.match(f.html(), /Please review this location change/); assert.match(f.html(), /BUR-TRANSFER-9/);
  assert.doesNotMatch(f.html(), /TRANSFER PLOT REQUEST/); f.click('Review & reply'); assert.deepEqual(calls, ['review']);
});

test('empty filtered results offer clear filters and closed transfers have an accurate empty state', () => {
  let cleared = false;
  const f = fixture('ApplicationEmptyState', { filtered: true, onClear: () => { cleared = true; } });
  assert.match(f.html(), /No matching records/); f.click('Clear filters'); assert.equal(cleared, true);
  f.props.filtered = false; f.props.stage = 'transfer'; f.props.closedTransfers = true; f.render();
  assert.match(f.html(), /No closed transfer requests/); assert.doesNotMatch(f.html(), /Clear filters/);
});
