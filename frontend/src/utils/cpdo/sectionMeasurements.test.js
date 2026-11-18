import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sectionMeasurements, formatSectionMeasurement, sectionMeasurementSummary } from './sectionMeasurements.js';
import { alignSectionGeometry } from '../shared/maps/sectionAlignment.js';

const R = 6371000, RAD = Math.PI / 180;
function polygon(points, degrees = 0, holes = []) {
  const angle = degrees * RAD;
  const coordinates = values => values.map(([x, y]) => {
    const east = x * Math.cos(angle) - y * Math.sin(angle), north = x * Math.sin(angle) + y * Math.cos(angle);
    return [121 + east / (R * RAD * Math.cos(14 * RAD)), 14 + north / (R * RAD)];
  });
  const close = values => { const result = coordinates(values); return [...result, [...result[0]]]; };
  return { type: 'Polygon', coordinates: [close(points), ...holes.map(close)] };
}
const rectangle = [[-50, -20], [50, -20], [50, 20], [-50, 20]];
const closeTo = (actual, expected, tolerance = 0.005) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);

test('a known metric rectangle has correct length, width, area, perimeter and all side lengths', () => {
  const geometry = polygon(rectangle), before = JSON.stringify(geometry), size = sectionMeasurements(geometry);
  closeTo(size.length, 100); closeTo(size.width, 40); closeTo(size.area, 4000); closeTo(size.perimeter, 280);
  [100, 40, 100, 40].forEach((length, index) => closeTo(size.edges[index].length, length));
  assert.equal(JSON.stringify(geometry), before);
});

test('rotated, reversed and open rings retain the same overall dimensions', () => {
  for (const angle of [0, 17, 37, 90, 131]) for (const reverse of [false, true]) {
    const geometry = polygon(reverse ? [...rectangle].reverse() : rectangle, angle);
    if (reverse) geometry.coordinates[0].pop();
    const size = sectionMeasurements(geometry);
    closeTo(size.length, 100); closeTo(size.width, 40); closeTo(size.area, 4000); closeTo(size.perimeter, 280);
  }
});

test('irregular sections use an enclosing footprint while area follows the actual concave boundary', () => {
  const size = sectionMeasurements(polygon([[0, 0], [100, 0], [100, 20], [20, 20], [20, 60], [0, 60]]));
  closeTo(size.length, 100); closeTo(size.width, 60); closeTo(size.area, 2800, 0.02); closeTo(size.perimeter, 320);
  assert.equal(size.edges.length, 6); assert.ok(size.area < size.length * size.width);
});

test('holes subtract from area and outer perimeter measures the outer boundary only', () => {
  const size = sectionMeasurements(polygon(rectangle, 0, [[[-10, -5], [10, -5], [10, 5], [-10, 5]]]));
  closeTo(size.area, 3800); closeTo(size.perimeter, 280); assert.equal(size.edges.length, 4);
});

test('missing, malformed and zero-area boundaries have no invented dimensions', () => {
  for (const geometry of [null, {}, { type: 'LineString', coordinates: [[1, 1], [2, 2]] }, { type: 'Polygon', coordinates: [] },
    { type: 'Polygon', coordinates: [[[1, 1], [2, 2], [3, 3], [1, 1]]] },
    { type: 'Polygon', coordinates: [[[1, 1], [Infinity, 2], [3, 1], [1, 1]]] },
    { type: 'Polygon', coordinates: [[[1, 1], [181, 2], [3, 1], [1, 1]]] },
    { type: 'Polygon', coordinates: [[[1, 1], [], [3, 1], [1, 1]]] }]) assert.equal(sectionMeasurements(geometry), null);
});

test('display-only section alignment does not change measurements of saved coordinates', () => {
  const alignment = JSON.parse(readFileSync(new URL('../../data/sectionAlignment.json', import.meta.url), 'utf8'));
  for (const entry of alignment.entries) {
    const source = { type: 'Polygon', coordinates: entry.before }, displayed = alignSectionGeometry(source);
    const original = sectionMeasurements(source), corrected = sectionMeasurements(displayed);
    if (!original) continue;
    closeTo(corrected.length, original.length, 1e-8); closeTo(corrected.width, original.width, 1e-8); closeTo(corrected.area, original.area, 1e-8);
  }
});

test('all shipped original cemetery sections produce positive measurements without altering the catalogue', () => {
  for (const cemetery of ['old', 'new']) {
    const catalogue = JSON.parse(readFileSync(new URL(`../../../../backend/api/data/${cemetery}_map_sections.json`, import.meta.url), 'utf8'));
    const before = JSON.stringify(catalogue);
    for (const feature of catalogue) {
      const size = sectionMeasurements(feature);
      assert.ok(size, `${cemetery} ${feature.properties.name}`); assert.ok(size.length >= size.width); assert.ok(size.width > 0); assert.ok(size.area > 0); assert.ok(size.perimeter > 0);
    }
    assert.equal(JSON.stringify(catalogue), before);
  }
});

test('display values use metres and square metres with an explicit approximate summary', () => {
  assert.equal(formatSectionMeasurement(12.34), '12.3 m'); assert.equal(formatSectionMeasurement(1200.5, 'm\u00b2'), '1,200.5 m\u00b2');
  assert.equal(formatSectionMeasurement(null), 'Unavailable'); assert.equal(sectionMeasurementSummary(null), '');
  assert.match(sectionMeasurementSummary(sectionMeasurements(polygon(rectangle))), /^Approx\. 100\.0 m \u00d7 40\.0 m \u00b7 4,000\.0 m\u00b2$/);
});
