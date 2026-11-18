import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSIGNED_STATUS_LABEL, inventoryStatusLabel } from './inventoryStatus.js';
import { buildInventory, filterInventory, inventoryCsv } from './cpdoInventory.js';
import { nicheRecordCounts, selectNicheRecords } from './nicheRecords.js';
import { burialCapacity } from './burialCapacity.js';

test('an assigned location is labelled awaiting burial with its API status unchanged', () => {
  const slot = { id: 'A-F1-C1', cemeteryMap: 'old', section: 'Section A', floor: 1, col: 1, status: 'reserved', burial_verification: 'reserved', name: 'Sample Person' };
  assert.equal(inventoryStatusLabel(slot.status), ASSIGNED_STATUS_LABEL);
  assert.equal(inventoryStatusLabel(slot.status, true), 'Awaiting burial');
  assert.doesNotMatch(inventoryStatusLabel(slot.status), /reserv/i);
  assert.equal(slot.status, 'reserved');
  assert.equal(nicheRecordCounts([slot], 'old').reserved, 1);
  assert.equal(selectNicheRecords([slot], { cemetery: 'old', status: 'reserved' })[0], slot);
  assert.equal(burialCapacity([slot]).confirmed, 0);
  assert.equal(burialCapacity([slot]).reserved, 1);
});

test('inventory CSV displays the assignment term while filtering keeps compatible status values', () => {
  const rows = buildInventory([], [{ id: 'A-F1-C1', cemeteryMap: 'old', section: 'Section A', floor: 1, col: 1, status: 'reserved' }]);
  const selected = filterInventory(rows, { cemetery: 'old', kind: 'niche', status: 'reserved' });
  assert.equal(selected.length, 1);
  const csv = inventoryCsv(selected);
  assert.match(csv, /Assigned — Awaiting Burial/);
  assert.doesNotMatch(csv, /reserved/i);
  assert.equal(selected[0].status, 'reserved');
});

test('other inventory status labels retain their meaning', () => {
  for (const [status, label] of [['available', 'Available'], ['occupied', 'Occupied'], ['maintenance', 'Maintenance'], ['', 'Not recorded']]) assert.equal(inventoryStatusLabel(status), label);
});
