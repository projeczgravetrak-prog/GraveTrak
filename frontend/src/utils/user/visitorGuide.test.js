import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVisitorSections, focusVisitorSection, visitorOpeningHours, visitorSectionAtPoint,
  visitorSectionBounds, visitorSectionForRecord } from './visitorGuide.js';

const polygon = (latitude, name = 'Section A') => ({ type: 'Feature', properties: { name },
  geometry: { type: 'Polygon', coordinates: [[[121.62, latitude], [121.621, latitude],
    [121.621, latitude + .001], [121.62, latitude + .001], [121.62, latitude]]] } });
const oldFeature = polygon(13.938), newFeature = polygon(13.931);
const sections = buildVisitorSections([], [oldFeature], [newFeature]);

test('guest sections keep Old and New Cemetery identities separate', () => {
  assert.equal(sections.length, 2);
  assert.notEqual(sections[0].key, sections[1].key);
  assert.equal(visitorSectionForRecord(sections, { section: 'A', cemetery_code: 'new' }).cemetery, 'new');
  assert.equal(visitorSectionForRecord(sections, { section: 'A', cemetery_code: 'old' }).cemetery, 'old');
  assert.equal(visitorSectionForRecord(sections, { section: 'A' }), null);
});

test('a grave without a section label can select its actual polygon', () => {
  assert.equal(visitorSectionForRecord(sections, { latitude: 13.9315, longitude: 121.6205 }).cemetery, 'new');
  assert.equal(visitorSectionAtPoint(sections, { lat: 13.9385, lng: 121.6205 }).cemetery, 'old');
  assert.equal(visitorSectionAtPoint(sections, [0, 0]), null);
  assert.equal(visitorSectionAtPoint(sections, [NaN, 121.62]), null);
  assert.equal(visitorSectionForRecord(sections, { section: 'A', cemetery_code: 'old', latlng: [13.9315, 121.6205] }).cemetery, 'old');
});

test('retired sections are absent and renamed sections retain their saved geometry', () => {
  const saved = { ...polygon(13.939, 'Memorial Garden'), id: 9,
    properties: { name: 'Memorial Garden', legacy_source_name: 'Section A', cemetery_code: 'old', is_active: true } };
  const renamed = buildVisitorSections([saved], [oldFeature], [newFeature]);
  const selected = visitorSectionForRecord(renamed, { section: 'Section A', cemetery_code: 'old' });
  assert.equal(selected.title, 'Memorial Garden');
  assert.equal(selected.geometry, saved.geometry);
  assert.equal(renamed.filter(section => section.cemetery === 'old').length, 1);
  assert.equal(buildVisitorSections([{ ...saved, properties: { ...saved.properties, is_active: false } }], [oldFeature], []).length, 0);
});

test('legacy plot labels cannot highlight a different polygon from the selected grave', () => {
  const catalogue = buildVisitorSections([], [], [newFeature, polygon(13.932, 'Section N')]);
  const section = visitorSectionForRecord(catalogue, { section: 'Section A', cemeteryMap: 'new', latlng: [13.9325, 121.6205] });
  assert.equal(section.title, 'Section N');
});

test('point selection respects polygon holes and MultiPolygon sections', () => {
  const withHole = polygon(13.938);
  withHole.geometry.coordinates.push([[121.6202, 13.9382], [121.6208, 13.9382], [121.6208, 13.9388], [121.6202, 13.9388], [121.6202, 13.9382]]);
  assert.equal(visitorSectionAtPoint([withHole], [13.9385, 121.6205]), null);
  assert.equal(visitorSectionAtPoint([withHole], [13.9381, 121.6201]), withHole);
  const multi = { geometry: { type: 'MultiPolygon', coordinates: [oldFeature.geometry.coordinates, newFeature.geometry.coordinates] } };
  assert.equal(visitorSectionAtPoint([multi], [13.9315, 121.6205]), multi);
  assert.deepEqual(visitorSectionBounds(multi), [[13.931, 121.62], [13.939, 121.621]]);
});

test('missing geometry cannot introduce a fake map destination', () => {
  assert.equal(visitorSectionBounds({}), null);
  assert.equal(visitorSectionBounds({ geometry: { type: 'Point', coordinates: [121.62, 13.938] } }), null);
  assert.equal(visitorSectionBounds({ geometry: { type: 'Polygon', coordinates: [[[121.62, 13.938], [121.62, 13.938], [121.62, 13.938]]] } }), null);
  assert.deepEqual(buildVisitorSections([{ id: 2, properties: { name: 'Unmapped', cemetery_code: 'old' } }], [], []), []);
});

test('focusing a section uses its complete bounds and allows room for the desktop sidebar', () => {
  let observed;
  const map = { getSize: () => ({ x: 1280, y: 900 }), stop() {}, fitBounds: (bounds, options) => { observed = { bounds, options }; } };
  assert.equal(focusVisitorSection(map, sections[0]), true);
  assert.deepEqual(observed.bounds, visitorSectionBounds(sections[0]));
  assert.equal(observed.options.paddingTopLeft[0], 328);
  assert.equal(observed.options.maxZoom, 21);
  focusVisitorSection(map, sections[1], { mobile: true, animate: false });
  assert.equal(observed.options.paddingTopLeft[0], 24);
  assert.equal(observed.options.animate, false);
  assert.equal(focusVisitorSection(map, {}), false);
  assert.equal(focusVisitorSection(null, sections[0]), false);
});

test('opening indicators use Philippine time regardless of the browser timezone', () => {
  // Wednesday in Manila, including a UTC date that is still Tuesday.
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-10T22:00:00Z')), { visiting: true, office: false });
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-11T00:00:00Z')), { visiting: true, office: true });
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-11T09:00:00Z')), { visiting: true, office: false });
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-11T10:00:00Z')), { visiting: false, office: false });
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-10T21:59:00Z')), { visiting: false, office: false });
});

test('weekend visiting hours remain open while the office stays closed', () => {
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-14T02:00:00Z')), { visiting: true, office: false });
  assert.deepEqual(visitorOpeningHours(new Date('2026-11-15T02:00:00Z')), { visiting: true, office: false });
});
