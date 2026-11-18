import test from 'node:test';
import assert from 'node:assert/strict';
import alignment from '../../../data/sectionAlignment.json' with { type: 'json' };
import boundary from '../../../data/oldCemeteryBoundary.json' with { type: 'json' };
import { alignSectionGeometry, alignSectionFeature, alignSectionCollection, sectionGeometryForSave } from './sectionAlignment.js';
import { containsPlanningCoordinate } from '../../cpdo/planningMapInteraction.js';

const xy = ([lng, lat]) => [(lng - 121.6206) * 111320 * Math.cos(13.9385 * Math.PI / 180), (lat - 13.9385) * 110540];
const center = ring => ring.slice(0, -1).map(xy).reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
const polygon = coordinates => ({ type: 'Polygon', coordinates, plot_layout: 'legacy-two-sided' });

test('trial rectangles share parallel edges, right-angle corners and their original centers', () => {
  for (const entry of alignment.entries) {
    const input = polygon(structuredClone(entry.before));
    const original = JSON.stringify(input);
    const result = alignSectionGeometry(input);
    assert.equal(JSON.stringify(input), original, `${entry.name}: source was mutated`);
    assert.equal(result.plot_layout, input.plot_layout);
    assert.deepEqual(result.coordinates[0][0], result.coordinates[0].at(-1));
    const points = result.coordinates[0].slice(0, -1).map(xy);
    const edges = points.map((p, i) => [points[(i + 1) % 4][0] - p[0], points[(i + 1) % 4][1] - p[1]]);
    for (let i = 0; i < 4; i++) {
      const a = edges[i], b = edges[(i + 1) % 4];
      assert(Math.abs((a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b)) < 1e-6, `${entry.name}: corner is not square`);
      const originalPoint = xy(entry.before[0][i]);
      assert(Math.hypot(points[i][0] - originalPoint[0], points[i][1] - originalPoint[1]) < 1, `${entry.name}: corner moved over 1 m`);
      if (containsPlanningCoordinate(boundary, entry.before[0][i])) assert(containsPlanningCoordinate(boundary, result.coordinates[0][i]), `${entry.name}: corner left the cemetery`);
    }
    const a = center(entry.before[0]), b = center(result.coordinates[0]);
    assert(Math.hypot(a[0] - b[0], a[1] - b[1]) < .0001, `${entry.name}: section center moved`);
    assert.deepEqual(alignSectionGeometry(result), result, `${entry.name}: alignment was applied twice`);
  }
});

test('metadata saves restore original geometry without losing layout metadata', () => {
  for (const entry of alignment.entries) {
    const input = polygon(entry.before);
    assert.deepEqual(sectionGeometryForSave(alignSectionGeometry(input)), input);
  }
});

test('New Cemetery, custom drawings, real edits, boundaries and inactive sections pass through', () => {
  const custom = polygon([[[121.621, 13.931], [121.622, 13.931], [121.622, 13.932], [121.621, 13.932], [121.621, 13.931]]]);
  assert.equal(alignSectionGeometry(custom), custom);
  assert.equal(sectionGeometryForSave(custom), custom);
  assert.equal(alignSectionGeometry(boundary), boundary);
  const changed = polygon(structuredClone(alignment.entries[0].after));
  changed.coordinates[0][1][0] += .00001;
  assert.equal(sectionGeometryForSave(changed), changed);
  const inactive = { properties: { is_active: false }, geometry: polygon(alignment.entries[0].before) };
  assert.equal(alignSectionFeature(inactive), inactive);
});

test('feature IDs, inventory metadata and source collections survive alignment', () => {
  const feature = { type: 'Feature', id: 41, properties: { name: 'Section A', cemetery_code: 'old', total_plots: 84 }, geometry: polygon(alignment.entries.find(e => e.name === 'Section A').before) };
  const source = { type: 'FeatureCollection', features: [feature] };
  const result = alignSectionCollection(source);
  assert.equal(result.features[0].id, feature.id);
  assert.equal(result.features[0].properties, feature.properties);
  assert.notDeepEqual(result.features[0].geometry, source.features[0].geometry);
  assert.equal(source.features[0], feature);
});

test('switching the trial off returns the exact original geometry', () => {
  const enabled = alignment.enabled;
  alignment.enabled = false;
  try {
    const source = polygon(alignment.entries[0].before);
    assert.equal(alignSectionGeometry(source), source);
    assert.equal(sectionGeometryForSave(source), source);
  } finally { alignment.enabled = enabled; }
});
