import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSavedPlotTarget, publicStackFloors } from './publicStackFloors.js';

const grave = { id: 'Section A-C1', section: 'A', column: 1, isPlotStack: true, floors: 4, cemeteryMap: 'old' };
const slots = Array.from({ length: 4 }, (_, index) => ({ id: `old-floor-${index + 1}`, section: 'Section A', floor: index + 1, col: 1, cemetery_map: 'old', status: 'occupied' }));
test('stack floors start at Floor 1 and retain exact records scoped to cemetery/section/column', () => {
  const other = [{ ...slots[0], id: 'new', cemetery_map: 'new' }, { ...slots[0], id: 'section-b', section: 'Section B' }, { ...slots[0], id: 'column-2', col: 2 }];
  const result = publicStackFloors(grave, [...slots, ...other]);
  assert.deepEqual(result.floors.map(group => group.floor), [1, 2, 3, 4]);
  assert.deepEqual(result.floors.map(group => group.records[0].id), ['old-floor-1', 'old-floor-2', 'old-floor-3', 'old-floor-4']);
});
test('custom floors and A/B compartments use recorded inventory rather than the section default', () => {
  const custom = [...slots, { ...slots[0], id: 'floor-6-b', floor: 6, slot_index: 2 }, { ...slots[0], id: 'floor-6-a', floor: 6, slot_index: 1 }];
  const before = JSON.stringify(custom), result = publicStackFloors(grave, custom);
  assert.deepEqual(result.floors.map(group => group.floor), [1, 2, 3, 4, 6]);
  assert.deepEqual(result.floors.at(-1).records.map(record => record.id), ['floor-6-a', 'floor-6-b']);
  assert.equal(JSON.stringify(custom), before);
});
test('a missing floor record does not invent an available niche or occupant', () => {
  const result = publicStackFloors(grave, []);
  assert.deepEqual(result.floors.map(group => group.floor), [1, 2, 3, 4]);
  assert.ok(result.floors.every(group => group.records.length === 0));
});
test('ground layouts cannot borrow apartment records and legacy stack IDs resolve their column', () => {
  assert.ok(publicStackFloors({ ...grave, isGroundPlotStack: true }, slots).floors.every(group => !group.records.length));
  const result = publicStackFloors({ id: 'Section A-old-C1', isPlotStack: true, cemeteryMap: 'old' }, slots);
  assert.equal(result.column, 1);assert.equal(result.floors[0].records[0].id, 'old-floor-1');
});

test('imported New Cemetery map cells link to their recorded niche floors despite a missing niche_column', () => {
  const props = { plot_id: 'NEW-S014-R01-C01', section_name: 'Section A', cemetery_code: 'new', niche_column: null, plot_number: 1, column: 1, floors: 4, rendered_center: [13.9316, 121.6203] };
  const newSlots = slots.map(row => ({ ...row, id: `Section A-new-F${row.floor}-C1`, cemetery_map: 'new' }));
  const target = publicSavedPlotTarget(props, [...slots, ...newSlots]);
  assert.equal(target.isGroundPlotStack, false);assert.equal(target.isPlotStack, true);
  assert.equal(target.id, 'Section A-C1');assert.deepEqual(target.latlng, props.rendered_center);
  const floors = publicStackFloors(target, [...slots, ...newSlots]).floors;
  assert.deepEqual(floors.map(group => group.records[0].id), [1, 2, 3, 4].map(f => `Section A-new-F${f}-C1`));
});

test('back-row saved and legacy map cells select the absolute stack column, including custom floors and A/B niches', () => {
  const newSlots = [{ id: 'Section A-new-F6-C63', section: 'Section A', floor: 6, col: 63, cemetery_map: 'new', slot_index: 1 }, { id: 'Section A-new-F6-C63-S2', section: 'Section A', floor: 6, col: 63, cemetery_map: 'new', slot_index: 2 }];
  const saved = publicSavedPlotTarget({ plot_id: 'NEW-S014-R02-C01', section_name: 'Section A', cemetery_code: 'new', plot_number: 63, column: 1, floors: 4 }, newSlots);
  const legacy = { id: 'Section A-C63', section: 'Section A', cemeteryMap: 'new', column: 1, isPlotStack: true };
  for (const target of [saved, legacy]) {
    const result = publicStackFloors(target, [...slots, ...newSlots]);
    assert.equal(result.column, 63);assert.deepEqual(result.floors.map(group => group.floor), [6]);
    assert.deepEqual(result.floors[0].records.map(row => row.slot_index), [1, 2]);
  }
});

test('unlinked saved ground cells remain separate from niche inventory in another cemetery or column', () => {
  const target = publicSavedPlotTarget({ plot_id: 'NEW-S014-R01-C02', section_name: 'Section A', cemetery_code: 'new', plot_number: 2, column: 2, floors: 4 }, slots);
  assert.equal(target.id, 'NEW-S014-R01-C02');assert.equal(target.isGroundPlotStack, true);
  assert.ok(publicStackFloors(target, slots).floors.every(group => group.records.length === 0));
});
