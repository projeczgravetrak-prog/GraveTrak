import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as submissions from './reportSubmissions.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/cemetery/ReportSubmissions.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);
const report = (extra = {}) => ({ id: 11, title: 'Submitted fixture', author: 'Staff fixture', submitted_at: '2026-11-13T00:00:00Z', period_from: '2026-01-01', period_to: '2026-01-31', status: 'pending', is_archived: false, snapshot: { metrics: { burials: 3 } }, ...extra });
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

async function fixture(role = 'staff', overrides = {}, props = {}) {
  const states = [], refs = [], effects = [], calls = [], exported = [], module = { exports: {} };
  let cursor = 0, refCursor = 0, effectCursor = 0, tree, poll;
  let rows = [report()];
  const api = {
    fetchOperationsReports: async () => rows.map(row => ({ ...row })),
    archiveOperationsReport: async (id, reason) => { calls.push(['archive', id, reason]); const updated = report({ is_archived: true, archive_reason: reason, archived_by_name: 'Staff fixture', archived_at: '2026-11-13T01:00:00Z' }); rows = [updated]; return updated; },
    restoreOperationsReport: async id => { calls.push(['restore', id]); const updated = report({ status: 'acknowledged', acknowledged_at: '2026-11-13T01:30:00Z', acknowledged_by_name: 'Mayor fixture' }); rows = [updated]; return updated; },
    ...overrides,
  };
  vm.runInNewContext(compiled, { module, exports: module.exports, AbortController,
    setInterval: fn => { poll = fn; return 1; }, clearInterval() {}, require: name => {
      if (name === 'react') return { useState(initial) { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; },
        useRef(initial) { const index = refCursor++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; },
        useEffect(fn, dependencies) { const index = effectCursor++; if (!effects[index] || dependencies.some((value, i) => value !== effects[index][i])) { effects[index] = dependencies; fn(); } } };
      if (name.endsWith('api.js')) return api;
      if (name.endsWith('reportSubmissions.js')) return submissions;
      if (name.endsWith('reportWorkbook.js')) return { downloadReportWorkbook: async (...args) => exported.push(args) };
      if (name.endsWith('CemeteryReports.jsx') || name.endsWith('ReportApplications.jsx')) return { default: () => null };
      return require(name);
    },
  });
  const render = () => { cursor = 0; refCursor = 0; effectCursor = 0; tree = module.exports.default({ role, canSubmit: false, ...props }); };
  const findButton = label => nodes(tree).find(node => node.type === 'button' && textOf(node).startsWith(label));
  render(); await flush(); render();
  return { calls, exported, api, render, findButton, html: () => renderToStaticMarkup(tree),
    async click(label) { const node = findButton(label); assert.ok(node, `Missing button ${label}`); await node.props.onClick(); await flush(); render(); },
    changeReason(value) { nodes(tree).find(node => node.type === 'textarea').props.onChange({ target: { value } }); render(); },
    async poll() { await poll(); render(); },
  };
}

test('staff archive moves the report into the sidebar Archive, preserving export and restore there', async () => {
  let opened = 0;
  const counts = [], restored = [];
  const f = await fixture('staff', {}, { onOpenArchive: () => opened++, onArchiveCount: count => counts.push(count) });
  assert.match(f.html(), /Pending \(1\)/); assert.equal(f.findButton('Archived'), undefined);
  assert.equal(counts.at(-1), 0);
  await f.click('Archive report'); assert.equal(f.calls.length, 0);
  assert.match(f.html(), /Mayor.*Office can still review/);
  await f.click('Cancel'); assert.equal(f.findButton('Confirm archive'), undefined);
  await f.click('Archive report'); f.changeReason('  Filed report  '); await f.click('Confirm archive');
  assert.deepEqual(f.calls, [['archive', 11, 'Filed report']]);
  assert.match(f.html(), /Pending \(0\)/); assert.equal(counts.at(-1), 1);
  assert.equal(f.findButton('Archived'), undefined); assert.equal(f.findButton('Restore report'), undefined);
  assert.doesNotMatch(f.html(), /Submitted fixture/);
  await f.click('View in Archive'); assert.equal(opened, 1);
  const archived = await fixture('staff', { fetchOperationsReports: f.api.fetchOperationsReports }, {
    archiveOnly: true, onRestored: value => restored.push(value), onArchiveCount: count => counts.push(count),
  });
  assert.match(archived.html(), /Archived Operations Reports/); assert.match(archived.html(), /Archived by Staff fixture/);
  assert.equal(archived.findButton('Pending'), undefined); assert.equal(archived.findButton('Archived'), undefined);
  assert.equal(archived.findButton('Submit Generated Report'), undefined);
  await archived.click('Export Submitted Excel'); assert.equal(archived.exported[0][0].metrics.burials, 3);
  await archived.click('Restore report'); assert.deepEqual(archived.calls[0], ['restore', 11]);
  assert.match(archived.html(), /No archived operations reports/); assert.equal(counts.at(-1), 0);
  assert.equal(restored[0].status, 'acknowledged');
  assert.match(archived.html(), /Report restored to Reports.*Acknowledged/);
});

test('failed archive keeps the report in its original tab and retains the reason for retry', async () => {
  const f = await fixture('staff', { archiveOperationsReport: async () => { throw new Error('Unable to archive report.'); } });
  await f.click('Archive report'); f.changeReason('Keep for retry'); await f.click('Confirm archive');
  assert.match(f.html(), /Unable to archive report/); assert.match(f.html(), /Pending \(1\)/);
  assert.match(f.html(), /Keep for retry/); assert.ok(f.findButton('Confirm archive'));
});

test('mayor review uses the submission status and has no staff archive controls', async () => {
  const f = await fixture('mayor', { fetchOperationsReports: async () => [report({ is_archived: true })] });
  assert.match(f.html(), /Pending \(1\)/); assert.ok(f.findButton('Acknowledge Report'));
  assert.equal(f.findButton('Archived'), undefined); assert.equal(f.findButton('Archive report'), undefined);
});

test('a stale refresh cannot put an archived report back into the pending tab', async () => {
  const f = await fixture();
  let resolve;
  f.api.fetchOperationsReports = () => new Promise(done => { resolve = done; });
  const pending = f.poll();
  await f.click('Archive report'); await f.click('Confirm archive');
  resolve([report()]); await pending;
  assert.match(f.html(), /Pending \(0\)/); assert.doesNotMatch(f.html(), /Submitted fixture/);
  assert.equal(f.findButton('Archived'), undefined);
});

test('restored reports open in the appropriate Reports tab and existing archives stay out of active reports', async () => {
  const rows = [report({ status: 'acknowledged' }), report({ id: 12, title: 'Archived fixture', is_archived: true })];
  const f = await fixture('staff', { fetchOperationsReports: async () => rows }, { initialTab: 'acknowledged' });
  assert.match(f.html(), /Acknowledged \(1\)/); assert.match(f.html(), /Submitted fixture/);
  assert.doesNotMatch(f.html(), /Archived fixture/); assert.equal(f.findButton('Restore report'), undefined);
});

test('failed restore retains the saved archive for retry', async () => {
  const f = await fixture('staff', {
    fetchOperationsReports: async () => [report({ is_archived: true })],
    restoreOperationsReport: async () => { throw new Error('Unable to restore report.'); },
  }, { archiveOnly: true });
  await f.click('Restore report');
  assert.match(f.html(), /Unable to restore report/); assert.match(f.html(), /Submitted fixture/);
  assert.ok(f.findButton('Restore report'));
});

test('archiving is personal organization and does not change the mayor review status', () => {
  assert.equal(submissions.submissionTab(report({ is_archived: true }), 'staff'), 'archived');
  assert.equal(submissions.submissionTab(report({ is_archived: true }), 'mayor'), 'pending');
  assert.equal(submissions.submissionTab(report({ is_archived: false, status: 'acknowledged' }), 'staff'), 'acknowledged');
});
