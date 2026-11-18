import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicLocationIndex, createPublicRecordResolver, publicRecordCemetery } from './publicRecordLocation.js';

const section = (id, cemetery, latitude) => ({ id, properties: { name: 'Section A', cemetery_code: cemetery, is_active: true, layout_rows: 1, layout_columns: 1 }, geometry: { type: 'Polygon', coordinates: [[[121.62, latitude], [121.6201, latitude], [121.6201, latitude + .0001], [121.62, latitude + .0001], [121.62, latitude]]] } });
const sections = [section(1, 'old', 13.938), section(2, 'new', 13.931)];
const plots = sections.map(s => ({ id: s.id, plot_id: `${s.properties.cemetery_code}-plot`, plot_number: 1, section_record: s.id, section_name: 'Section A', cemetery_code: s.properties.cemetery_code, location_description: 'Row 1, Column 1' }));
const newNiche = { id: 'Section A-new-F2-C1', name: 'New cemetery test record', section: 'Section A', floor: 2, col: 1, cemetery_map: 'new' };
const oldNiche = { ...newNiche, id: 'Section A-old-F2-C1', cemetery_map: 'old' };
const locationFor = buildPublicLocationIndex({ sections, plots });
const resolve = createPublicRecordResolver([oldNiche, newNiche], locationFor);

test('a New Cemetery niche without coordinates resolves its own Section A column, not Old Cemetery', () => {
  const result = resolve(newNiche);
  assert.equal(result.cemeteryMap, 'new');assert.ok(result.latlng[0] < 13.932);
  assert.ok(resolve(oldNiche).latlng[0] > 13.937);
});
test('stale recent/saved Old Cemetery coordinates are replaced using the live record identity', () => {
  const result = resolve({ id: newNiche.id, latlng: [13.9382, 121.6209], name: 'Outdated entry' });
  assert.equal(result.cemeteryMap, 'new');assert.deepEqual(result.latlng, resolve(newNiche).latlng);
  assert.equal(result.name, newNiche.name);
});
test('cemetery codes from the API take precedence over a stale camel-case cache field', () => {
  assert.equal(publicRecordCemetery({ cemeteryMap: 'old', cemetery_code: 'new' }), 'new');
  assert.equal(publicRecordCemetery({ id: 'Section A-new-F2-C1' }), 'new');
});

test('a uniquely identified live record repairs a stale saved cemetery as well as its coordinates', () => {
  const current = { ...newNiche, cemetery_map: undefined, cemetery_code: 'new' };
  const result = createPublicRecordResolver([current], locationFor)({ id: newNiche.id, cemetery_map: 'old', latlng: [13.9382, 121.6209] });
  assert.equal(publicRecordCemetery(result), 'new');assert.ok(result.latlng[0] < 13.932);
});
test('unmapped niches do not receive an invented cemetery-center destination', () => {
  const result = resolve({ ...newNiche, id: 'unknown', section: 'Unmapped section', latlng: [13.9382, 121.6209] });
  assert.equal(result.cemeteryMap, 'new');assert.equal(result.latlng, null);
});
test('ambiguous old history IDs cannot silently choose the first cemetery', () => {
  const ambiguous = createPublicRecordResolver([{ ...oldNiche, id: 'shared' }, { ...newNiche, id: 'shared' }], locationFor);
  assert.equal(ambiguous({ id: 'shared', latlng: [13.9382, 121.6209] }).latlng, null);
});
test('legacy New Cemetery geometry and explicit ground coordinates remain supported', () => {
  const legacy = buildPublicLocationIndex({ oldFeatures: [section('old', 'old', 13.938)], newFeatures: [section('new', 'new', 13.931)] });
  assert.ok(legacy(newNiche, 'new')[0] < 13.932);
  const direct = createPublicRecordResolver([], legacy)({ id: 'ground', cemetery_code: 'new', latitude: 13.9312, longitude: 121.6208 });
  assert.deepEqual(direct.latlng, [13.9312, 121.6208]);assert.equal(direct.cemeteryMap, 'new');
});

test('directions for a legacy back-row stack use its absolute column rather than the row-local column', () => {
  const legacy = buildPublicLocationIndex({ newFeatures: [section('new', 'new', 13.931)] });
  const result = createPublicRecordResolver([], legacy)({ id: 'Section A-C63', section: 'Section A', cemeteryMap: 'new', isPlotStack: true, column: 1 });
  assert.deepEqual(result.latlng, legacy({ ...newNiche, col: 63 }, 'new'));
  assert.notDeepEqual(result.latlng, legacy(newNiche, 'new'));
});
