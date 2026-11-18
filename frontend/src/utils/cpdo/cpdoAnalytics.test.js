import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCPDOInventory, inventoryPercentage } from './cpdoAnalytics.js';

test('fully plus partly occupied stacks are counted as stacks with occupants', () => {
  const rows = [{ kind: 'stack', status: 'occupied', counts: { occupied: 4 } }, ...Array.from({ length: 18 }, () => ({ kind: 'stack', status: 'partial', counts: { occupied: 1 } })), ...Array.from({ length: 1804 }, () => ({ kind: 'stack', status: 'available', counts: { occupied: 0 } }))];
  const counts = summarizeCPDOInventory(rows);
  assert.equal(counts.total, 1823);
  assert.equal(counts.occupied, 1);
  assert.equal(counts.partial, 18);
  assert.equal(counts.available, 1804);
  assert.equal(counts.withOccupants, 19);
  assert.equal(counts.withOccupantsRate, 1);
  assert.equal(counts.occupied + counts.partial + counts.available + counts.maintenance + counts.other, counts.total);
});

test('occupied niches in a maintenance stack are not lost or double counted', () => {
  const counts = summarizeCPDOInventory([{ kind: 'stack', status: 'maintenance', counts: { occupied: 2 } }, { kind: 'stack', status: 'maintenance', counts: { occupied: 0 } }, { kind: 'stack', status: 'other', counts: { occupied: 0 } }]);
  assert.equal(counts.withOccupants, 1);
  assert.equal(counts.maintenance, 2);
  assert.equal(counts.other, 1);
  assert.equal(counts.withOccupantsRate, 33.3);
  assert.equal(counts.occupied + counts.partial + counts.available + counts.maintenance + counts.other, 3);
});

test('niche totals remain independent and small occupancy is not rounded to zero', () => {
  const rows = [...Array.from({ length: 22 }, () => ({ status: 'occupied' })), ...Array.from({ length: 7820 }, () => ({ status: 'available' }))];
  const counts = summarizeCPDOInventory(rows);
  assert.equal(counts.occupied, 22);
  assert.equal(counts.available, 7820);
  assert.equal(counts.partial, 0);
  assert.equal(counts.rate, 0.3);
  assert.equal(inventoryPercentage(0, 0), 0);
});
