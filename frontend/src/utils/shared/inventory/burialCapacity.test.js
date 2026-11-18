import test from 'node:test';
import assert from 'node:assert/strict';
import { burialCapacity, monthlyConfirmedBurials } from './burialCapacity.js';
test('reserved and unverified occupied inventory never count as confirmed burials', () => {
  assert.deepEqual(burialCapacity([
    { status: 'available' }, { status: 'reserved', burial_verification: 'reserved' },
    { status: 'occupied', burial_verification: 'pending' },
    { status: 'occupied', burial_verification: 'confirmed' },
    { status: 'maintenance', burial_verification: 'confirmed' },
  ]), { total: 5, available: 1, reserved: 1, confirmed: 1, unverified: 1, maintenance: 1 });
});
test('monthly burials use confirmed actual dates and original cemetery, excluding unknown dates', () => {
  const rows = [
    { verification: 'confirmed', actual_burial_date: '2026-10-04', cemetery: 'new', burial_cemetery: 'old' },
    { verification: 'confirmed', actual_burial_date: null, cemetery: 'old' },
    { verification: 'reserved', actual_burial_date: '2026-10-04', cemetery: 'old' },
    { verification: 'confirmed', actual_burial_date: '2025-10-04', cemetery: 'old' },
  ];
  assert.equal(monthlyConfirmedBurials(rows, 'old', 2026)[9], 1);
  assert.equal(monthlyConfirmedBurials(rows, 'new', 2026)[9], 0);
});
