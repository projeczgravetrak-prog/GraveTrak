import test from 'node:test';
import assert from 'node:assert/strict';
import { staffMapTarget, staffMapRecords, staffNicheColumns, staffMapStatus, staffMapInventory } from './staffMapDetails.js';

const slots = [
  { id: 'old-1', section: 'Section A', cemeteryMap: 'old', col: 1, floor: 1, name: 'Old occupant' },
  { id: 'old-4', section: 'Section A', cemeteryMap: 'old', col: 1, floor: 4, name: 'Upper occupant' },
  { id: 'new-1', section: 'Section A', cemetery_map: 'new', col: 1, floor: 1, name: 'New occupant' },
  { id: 'old-2', section: 'Section A', cemeteryMap: 'old', col: 2, floor: 1 },
];

test('legacy and saved plot clicks resolve the same column and correct cemetery', () => {
  const legacy = staffMapTarget({ name: 'Section A-C1' }, 'old');
  const saved = staffMapTarget({ section_name: 'A', niche_column: 1, plot_id: 'OLD-001', cemetery_code: 'old' });
  assert.deepEqual(staffMapRecords(legacy, slots, [], []).map(s => s.id), ['old-4', 'old-1']);
  assert.deepEqual(staffMapRecords(saved, slots, [], []), staffMapRecords(legacy, slots, [], []));
  assert.deepEqual(staffMapRecords({ ...saved, cemeteryMap: 'new' }, slots, [], []).map(s => s.id), ['new-1']);
});

test('search selection shows just its saved niche; missing positions do not invent available records', () => {
  assert.deepEqual(staffMapRecords({ kind: 'niche', id: 'old-1', section: 'section a', col: 1, cemeteryMap: 'old' }, slots, [], []).map(s => s.id), ['old-1']);
  assert.deepEqual(staffMapRecords(staffMapTarget({ name: 'Section B-C1' }, 'old'), slots, [], []), []);
});

test('ground plots use exact identifiers and cemetery instead of row/column suffix guesses', () => {
  const target = staffMapTarget({ plot_id: 'OLD-S001-R01-C01', section_name: 'Section A', cemetery_code: 'old' });
  assert.equal(target.kind, 'plot');
  const plots = [{ id: 1, plot_id: target.plotId, cemetery_code: 'old' }, { id: 2, plot_id: target.plotId, cemetery_code: 'new' }];
  assert.deepEqual(staffMapRecords(target, slots, plots, []).map(s => s.id), [1]);
  assert.deepEqual(staffMapRecords({ kind: 'grave', id: 3 }, [], [], [{ id: 3 }, { id: 4 }]), [{ id: 3 }]);
});

test('saved cells with no niche records still show their linked ground burial', () => {
  const target = staffMapTarget({ plot_id: 'OLD-1', section_name: 'Section A', niche_column: 1 }, 'old');
  const plot = { id: 7, plot_id: 'OLD-1', cemetery_code: 'old', occupant: { name: 'Ground occupant' } };
  assert.deepEqual(staffMapRecords(target, [], [plot], []), [plot]);
  assert.deepEqual(staffMapRecords(target, slots, [plot], []).map(record => record.id), ['old-4', 'old-1', 7]);
});

test('imported cells lacking niche_column recover exact occupants through verified live inventory', () => {
  const rows = [
    { id: 'new-F1-C63', section: 'Section A', cemetery_map: 'new', col: 63, floor: 1, status: 'occupied', name: 'Sample occupant A' },
    { id: 'new-F6-C63-B', section: 'Section A', cemetery_map: 'new', col: 63, floor: 6, slot_index: 2, status: 'occupied', name: 'Sample occupant B' },
    { id: 'old-F1-C63', section: 'Section A', cemetery_map: 'old', col: 63, floor: 1, status: 'occupied', name: 'Other cemetery' },
  ];
  const props = { plot_id: 'NEW-S014-R02-C01', cemetery_code: 'new', section_name: 'Section A', niche_column: null, column: 1, plot_number: 63, status: 'available' };
  const target = staffMapTarget(props, 'new', rows);
  assert.equal(target.kind, 'column'); assert.equal(target.col, 63);
  assert.deepEqual(staffMapRecords(target, rows, [], []).map(record => record.id), ['new-F6-C63-B', 'new-F1-C63']);
  assert.equal(staffMapTarget({ ...props, plot_number: 64 }, 'new', rows).kind, 'plot');
  assert.equal(staffMapTarget({ ...props, section_name: 'Section B' }, 'new', rows).kind, 'plot');
});

test('map status and counts reflect niche occupants without changing stored ground records or counting people as columns', () => {
  const plots = [1, 2, 3].map(col => ({ plot_id: `OLD-${col}`, cemetery_code: 'old', section_name: 'Section A', plot_number: col, status: 'available' }));
  const rows = [
    { id: 'floor1', section: 'A', cemetery_map: 'old', col: 1, floor: 1, status: 'occupied' },
    { id: 'floor4', section: 'Section A', cemetery_map: 'old', col: 1, floor: 4, status: 'occupied' },
    { id: 'reserved', section: 'Section A', cemetery_map: 'old', col: 2, floor: 1, status: 'reserved' },
    { id: 'available', section: 'Section A', cemetery_map: 'old', col: 3, floor: 1, status: 'available' },
    { id: 'new', section: 'Section A', cemetery_map: 'new', col: 1, floor: 1, status: 'occupied' },
  ];
  const before = JSON.stringify({ plots, rows }), result = staffMapInventory(plots, rows, 'old');
  assert.deepEqual(result.positions.map(row => row.status), ['occupied', 'reserved', 'available']);
  assert.equal(result.positions.filter(row => row.status === 'occupied').length, 1);
  assert.deepEqual(result.niches, { total: 4, occupied: 2, reserved: 1, available: 1, maintenance: 0 });
  assert.equal(staffMapStatus(plots[0], 'old', staffNicheColumns(rows)), result.positions[0].status);
  assert.equal(staffMapStatus({ name: 'Section A-C1' }, 'old', staffNicheColumns(rows)), 'occupied');
  assert.equal(JSON.stringify({ plots, rows }), before);
});

test('ground maintenance and occupied records keep their status; unmatched map cells are not invented as available', () => {
  const rows = [{ section: 'Section A', cemeteryMap: 'old', col: 1, floor: 1, status: 'occupied' }];
  const index = staffNicheColumns(rows);
  const props = { section_name: 'Section A', cemetery_code: 'old', plot_number: 1, status: 'maintenance' };
  assert.equal(staffMapStatus(props, 'old', index), 'maintenance');
  assert.equal(staffMapStatus({ ...props, status: 'reserved' }, 'old', index), 'reserved');
  assert.equal(staffMapStatus({ plot_id: 'unlinked', section_name: 'Section B' }, 'old', index), null);
});
