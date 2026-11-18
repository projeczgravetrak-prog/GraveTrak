import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import { staffMapRecords } from './staffMapDetails.js';
import * as inventoryStatus from '../shared/inventory/inventoryStatus.js';

const require = createRequire(import.meta.url), module = { exports: {} };
const source = readFileSync(new URL('../../components/admin/cemetery/StaffMapDetails.jsx', import.meta.url), 'utf8');
vm.runInNewContext(transformSync(source, { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code, { module, exports: module.exports, require: name => {
  if (name === 'react') return { ...React, useEffect() {}, useRef: () => ({ current: null }) };
  if (name.endsWith('staffMapDetails.js')) return { staffMapRecords };
  if (name.endsWith('inventoryStatus.js')) return inventoryStatus;
  if (name.endsWith('ApartmentNicheWall.jsx')) return { memorialLabel: record => ({ name: record.name }) };
  if (name.endsWith('.css')) return {};
  return require(name);
} });
const props = { target: { kind: 'column', section: 'Section A', col: 1, cemeteryMap: 'old' }, slots: [], plots: [], graves: [] };
const panel = overrides => module.exports.default({ ...props, ...overrides });

test('loading or failed niche requests are not presented as missing records', () => {
  const loading = renderToStaticMarkup(panel({ loading: true }));
  assert.match(loading, /Loading niche records/); assert.doesNotMatch(loading, /No saved record/);
  const error = renderToStaticMarkup(panel({ error: 'Records could not load', onRetry() {} }));
  assert.match(error, /Records could not load/); assert.match(error, /Retry niche records/); assert.doesNotMatch(error, /No saved record/);
  assert.match(renderToStaticMarkup(panel()), /No saved record/);
});

test('loaded records show names on every linked floor and retain their exact manage action', () => {
  const slots = [1, 4].map(floor => ({ id: `floor-${floor}`, floor, col: 1, section: 'Section A', cemeteryMap: 'old', status: 'occupied', name: `Sample Person ${floor}` }));
  const managed = [], tree = panel({ slots, onManage: record => managed.push(record) });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Sample Person 1/); assert.match(html, /Sample Person 4/);
  const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
  nodes(tree).filter(node => node.props.className?.includes('staff-map-record-button'))[0].props.onClick();
  assert.equal(managed[0].id, 'floor-4');
});

test('assigned niche details display awaiting burial without changing the manage target', () => {
  const slot = { id: 'assigned', floor: 1, col: 1, section: 'Section A', cemeteryMap: 'old', status: 'reserved', name: 'Assigned Person' };
  const managed = [], tree = panel({ slots: [slot], onManage: record => managed.push(record) });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Assigned — Awaiting Burial/);
  assert.doesNotMatch(html, />reserved</i);
  const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
  nodes(tree).find(node => node.props.className?.includes('staff-map-record-button')).props.onClick();
  assert.equal(managed[0].status, 'reserved');
});
