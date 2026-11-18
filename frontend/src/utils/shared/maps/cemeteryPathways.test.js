import test from 'node:test';
import assert from 'node:assert/strict';
import alignment from '../../../data/pathwayAlignment.json' with { type: 'json' };
import { alignPathwayFeature, originalPathwayFeature, pathwayGeometryForSave } from './pathwayAlignment.js';
import { officePathwayFeatures, pathwayWeights, pathwayDrawingFeatures, renderCemeteryPathways } from './cemeteryPathways.js';
import { buildWalkingGraph, distanceMeters } from './pedestrianRouting.js';

const line = coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });

test('alignment is bounded, immutable, idempotent and reversible for metadata saves', () => {
  for (const entry of alignment.entries) {
    const original = line(structuredClone(entry.before));
    const snapshot = JSON.stringify(original);
    const adjusted = alignPathwayFeature(original);
    assert.equal(JSON.stringify(original), snapshot);
    assert.equal(adjusted.geometry.coordinates.length, original.geometry.coordinates.length);
    for (let i = 0; i < entry.before.length; i++) assert(distanceMeters([...entry.before[i]].reverse(), [...entry.after[i]].reverse()) < 1);
    assert.equal(alignPathwayFeature(adjusted), adjusted);
    assert.deepEqual(pathwayGeometryForSave(adjusted.geometry), original.geometry);
  }
});

test('New Cemetery, custom pathway edits and inactive pathways retain original coordinates', () => {
  const custom = line([[121.621, 13.931], [121.622, 13.932]]);
  assert.equal(alignPathwayFeature(custom), custom);
  assert.equal(pathwayGeometryForSave(custom.geometry), custom.geometry);
  const inactive = { ...line(alignment.entries[0].before), properties: { is_active: false } };
  assert.equal(alignPathwayFeature(inactive), inactive);
  const changed = line(structuredClone(alignment.entries[0].after));
  changed.geometry.coordinates[0][0] += .00002;
  assert.equal(pathwayGeometryForSave(changed.geometry), changed.geometry);
});

test('CPDO can recover original geometry without changing public or staff presentation', () => {
  const original = alignment.entries.map(entry => line(structuredClone(entry.before)));
  const publicPaths = original.map(alignPathwayFeature);
  const snapshot = JSON.stringify(publicPaths);
  assert.deepEqual(publicPaths.map(originalPathwayFeature), original);
  assert.equal(JSON.stringify(publicPaths), snapshot);
  assert.deepEqual(officePathwayFeatures(original, [], 'old'), officePathwayFeatures(publicPaths, [], 'old'));
  const custom = line([[121.62, 13.93], [121.621, 13.931]]);
  assert.equal(originalPathwayFeature(custom), custom);
});

test('display widths stay slim and bounded across zoom levels and saved metre widths', () => {
  const feature = { properties: { width_meters: 2 } };
  const a = pathwayWeights(feature, 19), b = pathwayWeights(feature, 20);
  assert(b.inner > a.inner);
  assert(b.inner < a.inner * 1.5);
  assert(a.outer > a.inner);
  assert.deepEqual(pathwayWeights({ properties: { width_meters: 4 } }, 19), a);
  for (const zoom of [16, 18, 19, 20, 22, 24, 28]) for (const width of [1, 2, 4, 20]) {
    const weights = pathwayWeights({ properties: { width_meters: width } }, zoom);
    assert(weights.inner <= 10);
    assert(weights.outer - weights.inner < 1.3);
  }
  assert.deepEqual(pathwayWeights(feature, 24), pathwayWeights(feature, 28));
  assert.deepEqual(pathwayWeights({}, 19), a);
  assert.deepEqual(pathwayWeights({ properties: { width_meters: -1 } }, 19), a);
});

test('drawing removes duplicate exports and fills only existing sub-metre junction gaps', () => {
  const a = line([[121, 14], [121.001, 14]]);
  const b = line([[121.0005, 14.000002], [121.0005, 14.001]]);
  const output = pathwayDrawingFeatures([a, structuredClone(a), b]);
  assert.equal(output.filter(f => !f.properties?.pathway_join).length, 2);
  assert.equal(output.filter(f => f.properties?.pathway_join).length, 1);
  const distant = line([[121.0005, 14.0001], [121.0005, 14.001]]);
  assert.equal(pathwayDrawingFeatures([a, distant]).filter(f => f.properties?.pathway_join).length, 0);
});

test('office pathway clicks retain legacy indices when archived replacements hide a base path', () => {
  const legacy = [line([[0, 0], [1, 0]]), line([[0, 1], [1, 1]])];
  const saved = [{ ...line([[0, 0], [1, 0]]), properties: { cemetery_code: 'old', description: '[legacy-path:old-0]', is_active: false } }];
  const result = officePathwayFeatures(legacy, saved, 'old');
  assert.equal(result.length, 1);
  assert.equal(result[0].properties._pathwayKey, 'legacy-path-old-1');
});

test('paved rendering draws curbs before surfaces, preserves clicks, rescales and cleans up', () => {
  const layers = [], events = new Map(), pane = { style: {} };
  let zoom = 19, clicked = 0;
  const map = { getPane: () => pane, getZoom: () => zoom, getCenter: () => ({ lat: 14 }),
    on: (name, fn) => events.set(name, fn), once: (name, fn) => events.set(name, fn), off: name => events.delete(name) };
  const L = { svg: options => options, geoJSON: (data, options) => {
    const layer = { data, options, writes: 0, addTo() { layers.push(this); return this; }, setStyle(fn) { this.writes++; this.options.style = fn; } };
    data.features.forEach(feature => options.onEachFeature?.(feature, { options: {} }));
    return layer;
  } };
  const source = line([[121, 14], [121.001, 14]]);
  renderCemeteryPathways(L, map, [source], { group: {}, onEachFeature: () => clicked++ });
  assert.equal(layers.length, 2);
  assert.equal(layers[0].options.interactive, false);
  assert.equal(clicked, 1);
  assert.equal(layers[1].options.style(source).dashArray, null);
  assert.equal(pane.style.zIndex, '390');
  const originalWidth = layers[1].options.style(source).weight;
  zoom = 20; events.get('zoomend')();
  assert(layers[1].options.style(source).weight > originalWidth);
  events.get('unload')();
  assert.equal(events.has('zoomend'), false);
});

test('the original and aligned Old Cemetery networks retain the same graph topology', () => {
  const original = alignment.entries.map(entry => line(entry.before));
  const adjusted = alignment.entries.map(entry => line(entry.after));
  const before = buildWalkingGraph(original), after = buildWalkingGraph(adjusted);
  assert.equal(before.nodes.length, after.nodes.length);
  const edges = graph => graph.edges.map(edge => [edge.a, edge.b].sort((a, b) => a - b).join(':')).sort();
  assert.deepEqual(edges(after), edges(before));
});
