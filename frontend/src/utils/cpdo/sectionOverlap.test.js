import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { polygonsOverlap, findSectionGeometryConflict, sectionOverlapMessage } from './sectionOverlap.js';
import { planningSectionName, findSectionConflict, resolvePlanningSections } from '../shared/maps/planningSections.js';

const cases = JSON.parse(readFileSync(new URL('../../../../backend/api/tests/fixtures/section_overlap_cases.json', import.meta.url), 'utf8'));
for (const scenario of cases) test(`section overlap: ${scenario.name}`, () => {
  const before = JSON.stringify(scenario);
  assert.equal(polygonsOverlap(scenario.first, scenario.second), scenario.expected);
  assert.equal(polygonsOverlap(scenario.second, scenario.first), scenario.expected);
  assert.equal(JSON.stringify(scenario), before);
});

const geometry = cases[0].first;
const section = (id, name, cemetery = 'old', extra = {}) => ({ id, type: 'Feature', geometry, properties: { id, name, cemetery_code: cemetery, ...extra } });

test('saved and archived sections block only the selected cemetery, and editing excludes its own ID', () => {
  const owner = section(1, 'Existing area'), archived = section(2, 'Archived area', 'old', { is_active: false });
  assert.equal(findSectionGeometryConflict(geometry, [section(3, 'Other cemetery', 'new'), owner], [], { cemetery: 'old' }), owner);
  assert.equal(findSectionGeometryConflict(geometry, [owner], [], { cemetery: 'old', excludeId: '1' }), undefined);
  assert.equal(findSectionGeometryConflict(geometry, [archived], [], { cemetery: 'old' }), archived);
  assert.match(sectionOverlapMessage(archived), /Archived area.*archived/);
});

test('original map sections are protected and only the original being upgraded can be excluded', () => {
  const originals = [section('original', 'Section A')];
  assert.equal(findSectionGeometryConflict(geometry, [], originals, { cemetery: 'old' }).properties.name, 'Section A');
  assert.equal(findSectionGeometryConflict(geometry, [], originals, { cemetery: 'old', legacySourceName: 'Section A' }), undefined);
  const saved = section(1, 'Renamed garden', 'old', { legacy_source_name: 'Section A' });
  assert.equal(findSectionGeometryConflict(geometry, [saved], originals, { cemetery: 'old', legacySourceName: 'Section A' }), saved);
});

test('permanently retired original sections do not reserve their released footprint', () => {
  assert.equal(findSectionGeometryConflict(geometry, [section('retired-1', 'Section A', 'old', { is_active: false, is_retired: true })], [section('original', 'Section A')], { cemetery: 'old' }), undefined);
});

test('backend New Cemetery original section catalogue matches the displayed source', () => {
  const source = JSON.parse(readFileSync(new URL('../../../anothermap.json', import.meta.url), 'utf8'));
  const backend = JSON.parse(readFileSync(new URL('../../../../backend/api/data/new_map_sections.json', import.meta.url), 'utf8'));
  const originals = new Map();
  for (const feature of source.features) if (feature.geometry?.type === 'Polygon') {
    const key = planningSectionName(feature.properties.name);
    if (!originals.has(key)) originals.set(key, feature.geometry);
  }
  assert.equal(backend.length, originals.size);
  for (const feature of backend) assert.deepEqual(feature.geometry, originals.get(planningSectionName(feature.properties.name)));
});

const workspace = readFileSync(new URL('../../components/admin/legacy/LegacyAdminWorkspace.jsx', import.meta.url), 'utf8');
function handler(name, next) {
  const start = workspace.indexOf(`  const ${name} =`), end = workspace.indexOf(`  const ${next} =`, start);
  assert.ok(start >= 0 && end > start);
  return `${workspace.slice(start, end)}\n${name}`;
}

test('manual drawing and coordinate entry stop before opening the section form when a conflict is found', () => {
  for (const [name, next] of [['finishSectionDrawing', 'undoSectionPoint'], ['previewCoordinateSection', 'finishSectionDrawing']]) {
    const events = [], points = geometry.coordinates[0].slice(0, -1).map(([lng, lat]) => ({ lng, lat }));
    const execute = vm.runInNewContext(handler(name, next), {
      window: {}, sectionCorners: points, cemeteries: [], activePlanningCemetery: 'old',
      planningMapRef: { current: { __sectionDraftLatLngs: points, __drawnItems: {}, fitBounds: () => events.push('fit') } },
      setSectionFormError() {}, warnSectionOverlap: candidate => { assert.equal(JSON.stringify(candidate), JSON.stringify(geometry)); return true; },
      stopManualSectionDrawing: () => events.push('stop'), setNewSectionGeometry: () => events.push('geometry'), setIsDrawingMode: () => events.push('mode'),
      setIsNewSectionModalOpen: () => events.push('form'), setIsCoordinateModalOpen: () => events.push('coordinate'), renderSectionDraft: () => events.push('preview'), showToast() {},
    });
    execute(); assert.deepEqual(events, []);
  }
});

function saveFixture(conflict, createError) {
  const events = [];
  const execute = vm.runInNewContext(handler('handleSaveNewSection', 'openCreateZoneModal'), {
    isSavingSection: false, editingZone: null, newSectionGeometry: geometry,
    newSectionData: { name: 'Proposed garden', zone_code: 'PROPOSED', rows: 1, columns: 1, estimated_stack_height: 1 },
    cemeterySections: [], activePlanningCemetery: 'old', siteData: { features: [] }, anotherMapData: { features: [] }, cemeteries: [{ id: 1, code: 'old' }],
    normalizeSectionName: planningSectionName, findSectionConflict, resolvePlanningSections,
    warnSectionOverlap: () => conflict, setSectionFormError: value => events.push(['form-error', value]), setIsSavingSection: value => events.push(['saving', value]),
    createCemeterySection: async () => { events.push(['create']); throw createError; },
    fetchCemeterySections: async () => { events.push(['recovery']); return { features: [] }; },
    setCemeterySectionsError: value => events.push(['load-error', value]), showToast: (...args) => events.push(['toast', ...args]),
  });
  return { execute, events };
}

test('save preflight blocks overlapping geometry before any API write', async () => {
  const f = saveFixture(true);
  await f.execute(); assert.equal(f.events.some(([kind]) => kind === 'create' || kind === 'saving'), false);
});

test('backend geometry rejection cannot be converted into a successful multi-step recovery', async () => {
  const error = Object.assign(new Error('Boundary overlaps Existing area'), { data: { geometry: ['Boundary overlaps Existing area'] } });
  const f = saveFixture(false, error); await f.execute();
  assert.equal(f.events.filter(([kind]) => kind === 'create').length, 1);
  assert.equal(f.events.some(([kind]) => kind === 'recovery'), false);
  assert.ok(f.events.some(([kind, value]) => kind === 'form-error' && value.includes('Boundary overlaps')));
});
