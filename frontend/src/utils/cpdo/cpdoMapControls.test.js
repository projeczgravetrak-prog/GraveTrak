import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../components/admin/cpdo/CPDOMapControls.jsx', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../../components/admin/legacy/LegacyAdminWorkspace.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const compiled = transformSync(source, { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = tree => React.isValidElement(tree) ? [tree, ...React.Children.toArray(tree.props.children).flatMap(nodes)] : [];
const hasClass = name => node => node.props.className?.split(' ').includes(name);

function fixture(overrides = {}) {
  let open = false, tree;
  const changes = [], views = [];
  const props = { visible: true, cemetery: 'old', locked: false, basemapTargetRef: { current: null }, onCemeteryChange: code => changes.push(code), onOverview: () => views.push('overview'), ...overrides };
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return { ...React, useEffect() {}, useId: () => 'cpdo-controls', useRef: () => ({ current: null }), useState: () => [open, value => { open = typeof value === 'function' ? value(open) : value; }] };
    if (name.endsWith('.css')) return {};
    if (name.endsWith('CemeteryLayoutPreview.jsx')) return { CemeteryLayoutIllustration: () => null };
    return require(name);
  } });
  const render = () => { tree = module.exports.default(props); return tree; };
  const find = predicate => nodes(tree).find(predicate);
  render();
  return { props, render, find, changes, views, click(predicate) { find(predicate).props.onClick(); render(); } };
}

test('CPDO controls keep the current cemetery visible and dispatch only the chosen cemetery or overview action', () => {
  const f = fixture();
  assert.equal(f.find(hasClass('cpdo-cemetery-options')).props.hidden, true);
  f.click(hasClass('cpdo-cemetery-trigger'));
  assert.equal(f.find(hasClass('cpdo-cemetery-options')).props.hidden, false);
  f.click(node => hasClass('cpdo-cemetery-preview')(node) && node.props['aria-pressed'] === true);
  assert.deepEqual(f.changes, [], 'Choosing the current cemetery does not rebuild its map');
  f.click(hasClass('cpdo-cemetery-trigger'));
  f.click(node => hasClass('cpdo-cemetery-preview')(node) && node.props['aria-pressed'] === false);
  assert.deepEqual(f.changes, ['new']);
  assert.equal(f.find(hasClass('cpdo-cemetery-options')).props.hidden, true);
  f.click(hasClass('cpdo-overview-trigger')); assert.deepEqual(f.views, ['overview']);
  f.props.visible = false; f.render();
  assert.equal(f.find(hasClass('cpdo-map-controls')).props.hidden, true);
});

test('the drawing/edit lock prevents cemetery switching and overview even if a disabled handler is invoked', () => {
  const f = fixture({ locked: true });
  assert.equal(f.find(hasClass('cpdo-cemetery-trigger')).props.disabled, true);
  f.click(hasClass('cpdo-cemetery-trigger'));
  assert.equal(f.find(hasClass('cpdo-cemetery-options')).props.hidden, true);
  f.click(node => hasClass('cpdo-cemetery-preview')(node) && node.props['aria-pressed'] === false);
  f.click(hasClass('cpdo-overview-trigger'));
  assert.deepEqual(f.changes, []); assert.deepEqual(f.views, []);
});

test('the actual workspace cemetery callback protects every pending drawing, edit and save state', () => {
  const block = workspace.slice(workspace.indexOf('<CPDOMapControls'));
  const start = block.indexOf('onCemeteryChange={') + 'onCemeteryChange={'.length;
  const callback = block.slice(start, block.indexOf('\n                }}', start) + '\n                }'.length);
  const flags = ['isDrawingMode', 'isDrawingPathway', 'isSectionMethodOpen', 'isSavingSection', 'isSavingPathway', 'isNewSectionModalOpen', 'isCoordinateModalOpen', 'isPathwayModalOpen'];
  for (const busy of [null, ...flags]) {
    const changed = [];
    const context = { ...Object.fromEntries(flags.map(name => [name, name === busy])), setActivePlanningCemetery: value => changed.push(value) };
    vm.runInNewContext(`(${callback})('new');`, context);
    assert.deepEqual(changed, busy ? [] : ['new'], busy || 'Idle cemetery change');
  }
});

test('existing section, redraw, and pathway click handlers ignore the controls while retaining normal drawing points', () => {
  const sectionHandlers = [...workspace.matchAll(/^([ \t]*)const handleDraftClick = (\(event\) => \{[\s\S]*?^\1\});/gm)].map(match => match[2]);
  const pathwayBlock = workspace.slice(workspace.indexOf('  const activatePathwayDrawing ='), workspace.indexOf('  const undoPathwayPoint ='));
  const pathwayHandler = pathwayBlock.match(/const handler = (\(event\) => \{[\s\S]*?\n    \});/)[1];
  assert.equal(sectionHandlers.length, 2);
  for (const handler of [...sectionHandlers, pathwayHandler]) {
    const map = { __sectionDraftLatLngs: [], __pathwayDraftLatLngs: [] }, counts = [];
    const callback = vm.runInNewContext(`(${handler})`, { map, setDrawPointCount: count => counts.push(count), setPathwayPointCount: count => counts.push(count), renderSectionDraft() {}, renderPathwayDraft() {} });
    const control = fixture().find(hasClass('cpdo-map-controls'));
    assert.ok(control.props.className.split(' ').includes('map-fab'));
    callback({ latlng: [14, 121], originalEvent: { target: { closest: selectors => selectors.includes('.map-fab') ? control : null } } });
    assert.deepEqual(counts, [], 'Map controls must not add a section/pathway point');
    callback({ latlng: [14, 121], originalEvent: { target: { closest: () => null } } });
    assert.deepEqual(counts, [1]);
  }
});
