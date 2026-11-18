import test from 'node:test';
import assert from 'node:assert/strict';
import { staffAvailableSections, staffBurialActivity, staffFloorCapacity } from './staffAnalytics.js';

test('floor capacity counts real A/B niches and custom floors separately within the selected cemetery', () => {
  const rows = [
    { cemeteryMap: 'old', floor: 1, col: 1, slot_index: 1, status: 'occupied' },
    { cemetery_map: 'old', floor: 1, col: 1, slot_index: 2, status: 'reserved' },
    { cemeteryMap: 'old', floor: 6, col: 1, status: 'maintenance' },
    { cemeteryMap: 'new', floor: 1, col: 1, status: 'available' },
    { cemeteryMap: 'old', floor: 'not recorded', status: 'custom' },
  ];
  const before = JSON.stringify(rows), floors = staffFloorCapacity(rows, 'old');
  assert.deepEqual(floors.map(row => row.floor), [1, 6, null]);
  assert.equal(floors[0].total, 2); assert.equal(floors[0].occupied, 1); assert.equal(floors[0].reserved, 1);
  assert.equal(floors[1].maintenance, 1); assert.equal(floors[2].other, 1);
  assert.equal(floors.reduce((sum, row) => sum + row.total, 0), 4);
  for (const row of floors) assert.equal(row.available + row.occupied + row.reserved + row.maintenance + row.other, row.total);
  assert.equal(JSON.stringify(rows), before);
  assert.deepEqual(staffFloorCapacity([], 'old'), []);
});

test('availability ranks by count, normalizes section aliases, and excludes assigned, occupied and other cemeteries', () => {
  const rows = [];
  for (const [section, count] of [['Section B', 4], ['A', 2], ['Section A', 2], ['Section C', 3], ['Section D', 2], ['Section E', 1], ['Section F', 1]]) {
    for (let index = 0; index < count; index++) rows.push({ section, status: 'available', cemeteryMap: 'old' });
  }
  rows.push({ section: 'Section A', status: 'occupied', cemeteryMap: 'old' }, { section: 'Section A', status: 'reserved', cemeteryMap: 'old' }, { section: 'Section Z', status: 'available', cemeteryMap: 'new' });
  const result = staffAvailableSections(rows, 'old');
  assert.equal(result.length, 5);
  assert.deepEqual(result.map(row => row.available), [4, 4, 3, 2, 1]);
  assert.equal(result[0].total, 6);
  assert.equal(result[0].reserved, 1);
  assert.equal(result[1].name, 'Section B');
  assert.equal(staffAvailableSections(rows, 'new')[0].name, 'Section Z');
  assert.deepEqual(staffAvailableSections([{ cemeteryMap: 'old', section: 'A', status: 'reserved' }], 'old'), []);
});

test('activity counts unique confirmed actual burials only, using the original burial cemetery and Manila month boundary', () => {
  const now = new Date('2026-10-31T16:30:00Z'); // November 1 in Manila.
  const confirmed = { id: 1, verification: 'confirmed', actual_burial_date: '2026-11-01', cemetery: 'old' };
  const records = [confirmed, confirmed,
    { ...confirmed, id: 2, verification: 'reserved' },
    { ...confirmed, id: 3, verification: 'pending' },
    { ...confirmed, id: 4, actual_burial_date: null },
    { ...confirmed, id: 5, actual_burial_date: '2026-02-30' },
    { ...confirmed, id: 6, actual_burial_date: '2026-11-02' },
    { ...confirmed, id: 7, cemetery: 'new' },
    { ...confirmed, id: 8, cemetery: 'new', burial_cemetery: 'old', actual_burial_date: '2026-10-04' },
    { ...confirmed, id: 9, actual_burial_date: '2026-04-30' },
  ];
  const data = staffBurialActivity(records, 'old', 6, now);
  assert.equal(data.today, '2026-11-01'); assert.equal(data.rows.length, 6);
  assert.equal(data.rows[0].key, '2026-06'); assert.equal(data.rows.at(-1).partial, true);
  assert.equal(data.total, 2); assert.equal(data.rows.at(-1).burials, 1); assert.equal(data.rows.at(-2).burials, 1);
  assert.equal(data.undated, 2);
  assert.equal(staffBurialActivity(records, 'new', 6, now).total, 1);
});

test('12-month activity crosses year boundaries and leaves genuine zero months visible', () => {
  const data = staffBurialActivity([], 'old', 12, new Date('2026-01-05T00:00:00Z'));
  assert.equal(data.rows[0].key, '2025-02'); assert.equal(data.rows.at(-1).key, '2026-01');
  assert.ok(data.rows.every(row => row.burials === 0));
  assert.equal(data.rows.filter(row => row.partial).length, 1);
  assert.equal(data.total, 0); assert.equal(data.undated, 0);
});
