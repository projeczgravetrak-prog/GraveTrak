import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import { publicStackFloors } from './publicStackFloors.js';
import * as inventoryStatus from '../shared/inventory/inventoryStatus.js';

// Render the actual component and exercise its record actions without a browser
// or private inventory. Hooks are synchronous because this panel has no state.
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../components/PublicPlotStack.jsx', import.meta.url), 'utf8');
const compiled = transformSync(source, { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const module = { exports: {} };
vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
  if (name === 'react') return { ...React, useMemo: fn => fn(), useId: () => 'plot-details', useRef: () => ({ current: null }), useEffect() {} };
  if (name.endsWith('publicStackFloors.js')) return { publicStackFloors };
  if (name.endsWith('inventoryStatus.js')) return inventoryStatus;
  if (name.endsWith('.css')) return {};
  return require(name);
} });
const PublicPlotStack = module.exports.default;
const grave = { id: 'Section A-C1', section: 'Section A', column: 1, floors: 4, isPlotStack: true, cemeteryMap: 'old', latlng: [13.939, 121.6203] };
const slots = Array.from({ length: 4 }, (_, index) => ({ id: `old-F${index + 1}-C1`, section: 'Section A', floor: index + 1, col: 1, cemeteryMap: 'old', status: 'occupied', name: `Person ${index + 1} (1940 - 2020)` }));
const nodes = tree => React.isValidElement(tree) ? [tree, ...React.Children.toArray(tree.props.children).flatMap(nodes)] : [];
const render = overrides => PublicPlotStack({ grave, slots, ...overrides });
const hasClass = name => node => node.props.className?.split(' ').includes(name);

test('one plot click shows every deceased and floor immediately, scoped to the selected plot', () => {
  const foreign = [{ ...slots[0], id: 'other-cemetery', cemeteryMap: 'new', name: 'Other cemetery person' }, { ...slots[0], id: 'other-column', col: 2, name: 'Other plot person' }];
  const tree = render({ slots: [...slots, ...foreign] }), html = renderToStaticMarkup(tree);
  for (let floor = 1; floor <= 4; floor++) {
    assert.ok(html.includes(`Person ${floor}`));
    assert.ok(html.includes(`Floor ${floor}`));
  }
  assert.match(html, /4 deceased/);
  assert.match(html, /All floors shown/);
  assert.doesNotMatch(html, /Other cemetery person|Other plot person/);
  assert.equal(nodes(tree).filter(hasClass('gp-stack-record')).length, 4);
  assert.equal(nodes(tree).some(node => ['tab', 'tabpanel', 'tablist'].includes(node.props.role)), false);
});

test('custom floors and A/B slots are visible together with their own dates and exact detail/save targets', () => {
  const extra = [
    { ...slots[0], id: 'old-F6-C1', floor: 6, slot_index: 1, name: 'Person Six A', dates: '1930 - 2010' },
    { ...slots[0], id: 'old-F6-C1-S2', floor: 6, slot_index: 2, name: 'Person Six B (1935 - 2015)' },
  ];
  const viewed = [], saved = [];
  const tree = render({ slots: [...slots, ...extra], onSelectFloor: target => viewed.push(target), onSaveGrave: target => saved.push(target) });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /6 deceased/);
  for (const text of ['Floor 6, Slot A', 'Floor 6, Slot B', 'Person Six A', 'Person Six B', '1930 - 2010', '1935 - 2015']) assert.ok(html.includes(text));
  const details = nodes(tree).filter(hasClass('gp-stack-view'));
  const saves = nodes(tree).filter(hasClass('gp-stack-save'));
  assert.equal(details.length, 6); assert.equal(saves.length, 6);
  details.at(-1).props.onClick(); saves.at(-1).props.onClick();
  for (const target of [viewed[0], saved[0]]) {
    assert.equal(target.id, extra[1].id);
    assert.equal(target.floor, 6); assert.equal(target.slot_index, 2);
    assert.equal(target.cemeteryMap, 'old'); assert.equal(target.col, 1);
    assert.equal(target.isPlotStack, false);
    assert.deepEqual(Array.from(target.latlng), grave.latlng);
    assert.match(target.location, /Floor 6, Column 1, Slot B/);
  }
});

test('empty, available and unavailable floors do not invent occupants or offer record actions', () => {
  const empty = render({ slots: [] }), emptyHtml = renderToStaticMarkup(empty);
  assert.match(emptyHtml, /No deceased recorded/);
  assert.equal(nodes(empty).filter(hasClass('gp-stack-missing')).length, 4);
  const tree = render({ slots: slots.map((record, index) => ({ ...record, name: '', status: ['available', 'reserved', 'maintenance', 'occupied'][index] })), onSaveGrave() {}, onSelectFloor() {} });
  const html = renderToStaticMarkup(tree);
  for (const text of ['No occupant assigned.', 'This niche is unavailable.', 'This niche is under maintenance.', 'Name not recorded', 'Assigned — Awaiting Burial']) assert.ok(html.includes(text));
  assert.match(html, /1 deceased/);
  assert.equal(nodes(tree).filter(hasClass('gp-stack-save')).length, 1);
  assert.equal(nodes(tree).filter(hasClass('gp-stack-view')).length, 0);
});

test('saved and busy states apply to individual records; guests still see all names and plot directions', () => {
  const tree = render({ onSaveGrave() {}, isGraveSaved: record => record.id === slots[3].id, saveBusy: true });
  assert.equal(nodes(tree).filter(hasClass('gp-stack-saved')).length, 1);
  assert.equal(nodes(tree).filter(hasClass('gp-stack-save')).length, 3);
  assert.ok(nodes(tree).filter(hasClass('gp-stack-save')).every(button => button.props.disabled));
  let directions = 0, closed = 0;
  const guest = render({ onDirections: () => directions++, onClose: () => closed++ });
  assert.equal(nodes(guest).filter(hasClass('gp-stack-occupant')).length, 4);
  assert.equal(nodes(guest).filter(hasClass('gp-stack-view')).length, 0);
  assert.equal(nodes(guest).filter(hasClass('gp-stack-save')).length, 0);
  nodes(guest).find(hasClass('gp-directions')).props.onClick();
  nodes(guest).find(hasClass('gp-close')).props.onClick();
  assert.equal(directions, 1); assert.equal(closed, 1);
});
