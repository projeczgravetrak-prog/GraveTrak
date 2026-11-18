import test from 'node:test';
import assert from 'node:assert/strict';
import { nicheRecordCounts, selectNicheRecords } from './nicheRecords.js';

const rows = [
  { id: 'old-b', cemeteryMap: 'old', section: 'cluster 10', floor: 6, col: 1, slot_index: 2, status: 'reserved', name: 'Maria Santos' },
  { id: 'old-a', cemeteryMap: 'old', section: 'cluster 10', floor: 6, col: 1, slot_index: 1, status: 'available', name: '' },
  { id: 'cluster-2', cemeteryMap: 'old', section: 'cluster 2', floor: 1, col: 1, status: 'maintenance', name: '' },
  { id: 'section-a', cemeteryMap: 'old', section: 'Section A', floor: 1, col: 1, status: 'occupied', name: 'Jose Cruz' },
  { id: 'new-a', cemeteryMap: 'new', section: 'Section A', floor: 1, col: 1, status: 'occupied', name: 'Maria Santos' },
];
test('cemetery totals count individual A/B slots and every supported status separately', () => {
  assert.deepEqual(nicheRecordCounts(rows, 'old'), { total: 4, available: 1, occupied: 1, reserved: 1, maintenance: 1 });
  assert.equal(nicheRecordCounts(rows, 'new').total, 1);
});
test('search, section, extra floors and statuses combine without crossing cemeteries', () => {
  assert.deepEqual(selectNicheRecords(rows, { cemetery: 'old', query: 'maria santos', section: 'cluster 10', floor: '6', status: 'reserved' }).map(r => r.id), ['old-b']);
  assert.equal(selectNicheRecords(rows, { cemetery: 'old', floor: '5' }).length, 0);
  assert.deepEqual(selectNicheRecords(rows, { cemetery: 'old', status: 'maintenance' }).map(r => r.id), ['cluster-2']);
});
test('natural section order and A/B position order retain records without mutating the source', () => {
  const before = JSON.stringify(rows);
  assert.deepEqual(selectNicheRecords(rows, { cemetery: 'old' }).map(r => r.id), ['section-a', 'cluster-2', 'old-a', 'old-b']);
  assert.equal(JSON.stringify(rows), before);
  assert.equal(selectNicheRecords(rows, { cemetery: 'new', sort: 'name-desc' })[0].id, 'new-a');
});
