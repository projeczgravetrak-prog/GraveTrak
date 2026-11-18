import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as measurements from './sectionMeasurements.js';
import * as sections from '../shared/maps/planningSections.js';
import * as browser from './planningBrowser.js';

const require = createRequire(import.meta.url);
const compile = filename => transformSync(readFileSync(new URL(`../../components/admin/cpdo/${filename}`, import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const compiledPanel = compile('PlanningZonesPanel.jsx'), compiledMeasurements = compile('SectionMeasurements.jsx');
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : node == null ? '' : String(node);
const geometry = { type: 'Polygon', coordinates: [[[121, 14], [121.001, 14], [121.001, 14.0004], [121, 14.0004], [121, 14]]] };
const zone = { id: 21, type: 'Feature', geometry, properties: { name: 'Measurement Fixture', cemetery_code: 'old', is_active: true, status: 'active' } };

function fixture(overrides = {}) {
  const states = [], refs = [], calls = [], forwarded = { current: null };
  let cursor, refCursor, effects = [], tree;
  const props = { cemetery: 'old', sections: [zone], pathways: [], capacities: new Map(), normalize: value => String(value).toLowerCase(), collapsed: false,
    mapSection: 'all', mapStatus: 'all', onCollapse() {}, onNewSection() {}, onNewPathway() {}, onMapSection() {}, onMapStatus() {}, onClearMapFilters() {},
    onManageAll() {}, onViewSection: value => calls.push(['view', value]), onEditSection: value => calls.push(['edit', value]), onManageNiches() {}, onArchiveSection() {}, ...overrides };
  const react = { forwardRef: fn => fn, useId: () => 'measurements-fixture', useMemo: fn => fn(),
    useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], value => states[index] = typeof value === 'function' ? value(states[index]) : value]; },
    useRef(initial) { const index = refCursor++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; },
    useEffect: effect => effects.push(effect), useImperativeHandle(ref, create) { ref.current = create(); },
  };
  const evaluate = code => {
    const module = { exports: {} };
    vm.runInNewContext(code, { module, exports: module.exports, require: name => {
      if (name === 'react') return react;
      if (name.endsWith('sectionMeasurements.js')) return measurements;
      if (name.endsWith('planningSections.js')) return sections;
      if (name.endsWith('planningBrowser.js')) return browser;
      if (name.endsWith('SectionMeasurements.jsx')) return evaluate(compiledMeasurements);
      if (name.endsWith('.css')) return {};
      return require(name);
    } });
    return module.exports;
  };
  const Panel = evaluate(compiledPanel).default;
  const render = () => { cursor = 0; refCursor = 0; effects = []; tree = Panel(props, forwarded); effects.forEach(effect => effect()); };
  const find = predicate => nodes(tree).find(predicate);
  render();
  return { props, calls, forwarded, render, find, html: () => renderToStaticMarkup(tree),
    select() { find(node => node.props.className === 'planning-browser-card-summary').props.onClick(); render(); },
    click(label) { const button = find(node => node.type === 'button' && textOf(node).startsWith(label)); assert.ok(button); button.props.onClick(); render(); },
  };
}

test('selecting a section shows metric dimensions, area, perimeter and the survey qualification', () => {
  const f = fixture(); assert.doesNotMatch(f.html(), /Map measurements/);
  f.select();
  for (const text of ['Map measurements', 'Estimated', 'Overall length', 'Overall width', 'Section area', 'Outer perimeter', 'Boundary side lengths', 'verified survey']) assert.ok(f.html().includes(text), text);
  assert.match(f.html(), /Side 1/); assert.match(f.html(), /Side 4/); assert.match(f.html(), /m²/);
  assert.match(f.html(), /smallest rectangle surrounding/);
  const expected = measurements.sectionMeasurements(geometry);
  assert.ok(f.html().includes(measurements.formatSectionMeasurement(expected.length)));
  f.click('View on Map'); f.click('Edit Section Details'); assert.deepEqual(f.calls.map(([kind]) => kind), ['view', 'edit']); assert.equal(f.calls[0][1], zone);
});

test('selecting the section from the map reveals its measurements through the existing Zones callback', () => {
  const f = fixture();
  f.forwarded.current.revealSection('Measurement Fixture', 'old'); f.render(); f.render();
  assert.match(f.html(), /Map measurements/); assert.equal(f.find(node => node.props.className === 'planning-browser-card-summary').props['aria-expanded'], true);
});

test('missing geometry shows an unavailable explanation instead of a zero size', () => {
  const f = fixture({ sections: [{ ...zone, geometry: {} }] }); f.select();
  assert.match(f.html(), /valid saved section boundary is needed/); assert.doesNotMatch(f.html(), /0\.0 m/);
});

test('changing cemetery uses that section geometry rather than retaining another cemetery dimensions', () => {
  const larger = { ...zone, id: 22, geometry: { type: 'Polygon', coordinates: [[[121, 14], [121.002, 14], [121.002, 14.0008], [121, 14.0008], [121, 14]]] } };
  const f = fixture(); f.select(); const oldArea = measurements.formatSectionMeasurement(measurements.sectionMeasurements(geometry).area, 'm²');
  f.props.cemetery = 'new'; f.props.sections = [larger]; f.render(); assert.doesNotMatch(f.html(), /Map measurements/);
  f.select(); assert.ok(!f.html().includes(oldArea)); assert.ok(f.html().includes(measurements.formatSectionMeasurement(measurements.sectionMeasurements(larger.geometry).area, 'm²')));
});
