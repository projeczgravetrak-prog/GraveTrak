import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import { publicRecordCemetery } from './publicRecordLocation.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/NavigationArrivalPrompt.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : node == null ? '' : String(node);

function fixture(destination, source = 'gps') {
  const module = { exports: {} }, calls = [];
  let modalProps;
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name.endsWith('Modal.jsx')) return { __esModule: true, default: props => { modalProps = props; return React.createElement('section', { role: 'dialog' }, React.createElement('h2', {}, props.title), props.children); } };
    if (name.endsWith('publicRecordLocation.js')) return { publicRecordCemetery };
    if (name.endsWith('.css')) return {};
    return require(name);
  } });
  const tree = module.exports.default({ arrival: { source, destination }, onConfirm: () => calls.push('confirm'), onContinue: () => calls.push('continue') });
  const html = renderToStaticMarkup(tree);
  return { calls, html, modalProps, button: label => nodes(tree).find(node => node.type === 'button' && textOf(node).startsWith(label)) };
}

test('GPS prompt shows the selected niche, cemetery, occupant, ID and level before confirming', () => {
  const f = fixture({ _isCol: true, cemeteryMap: 'new', name: 'Fixture occupant', grave_id: 'Section A-new-F2-C3', section: 'Section A', floor: 2, col: 3 });
  for (const text of ['Malapit ka na sa destination', 'tamang niche', 'Lucena New Public Cemetery', 'Fixture occupant', 'Section A-new-F2-C3', 'Level', 'Column', 'GPS estimate lang']) assert.ok(f.html.includes(text), text);
  assert.deepEqual(f.calls, []); f.button('Oo, nakita ko na').props.onClick(); assert.deepEqual(f.calls, ['confirm']);
});

test('Not yet and closing the dialog continue navigation rather than confirming', () => {
  const f = fixture({ id: 'PLOT-FIXTURE', cemeteryMap: 'old', name: 'Fixture occupant' });
  assert.match(f.html, /tamang plot/); f.button('Hindi pa').props.onClick(); f.modalProps.onClose();
  assert.deepEqual(f.calls, ['continue', 'continue']);
});

test('manual confirmation never claims GPS proximity and shows missing identity without inventing a level', () => {
  const f = fixture({ id: 'PLOT-FIXTURE', cemeteryMap: 'old', name: 'Multi-level Plot' }, 'manual');
  assert.match(f.html, /Kumpirmahin ang destinasyon/); assert.doesNotMatch(f.html, /Malapit ang GPS location/);
  assert.match(f.html, /PLOT-FIXTURE/); assert.doesNotMatch(f.html, /<dt>Level<\/dt>/); assert.doesNotMatch(f.html, /<strong>Multi-level Plot<\/strong>/);
});
