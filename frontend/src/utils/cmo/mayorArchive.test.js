import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleOfficeRecords, restoredRecordTab } from './mayorArchive.js';

test('archiving hides only the matching closed office record without changing business data', () => {
  const records = [
    { id: 1, status: 'completed', niche: 'A-1', burial_date: '2026-10-10' },
    { id: 2, status: 'cancelled', cancellation_reason: 'Withdrawn' },
    { id: 3, status: 'rejected', rejection_reason: 'Duplicate' },
  ];
  const before = structuredClone(records);
  const archives = [{ kind: 'application', target_id: '1' }, { kind: 'transfer', target_id: 2 }];
  assert.deepEqual(visibleOfficeRecords(records, archives, 'application').map(row => row.id), [2, 3]);
  assert.deepEqual(records, before);
  assert.deepEqual(visibleOfficeRecords(records, [{ ...archives[0], restored_at: '2026-11-10T00:00:00Z' }], 'application'), before);
});

test('active applications stay visible even when stale archive metadata names their IDs', () => {
  const records = ['pending_review', 'action_required', 'documents_complete', 'approved', 'for_interview', 'scheduled', 'slot_assigned']
    .map((status, id) => ({ id, status }));
  const archives = records.map(row => ({ kind: 'application', target_id: row.id }));
  assert.deepEqual(visibleOfficeRecords(records, archives, 'application'), records);
});

test('transfer archives never hide open transfers or unrelated support messages', () => {
  const rows = [
    { id: 1, kind: 'transfer', status: 'open' },
    { id: 2, kind: 'transfer', status: 'resolved' },
    { id: 3, kind: 'transfer', status: 'cancelled' },
    { id: 4, kind: 'support', status: 'resolved' },
  ];
  const archives = rows.map(row => ({ kind: 'transfer', target_id: row.id }));
  assert.deepEqual(visibleOfficeRecords(rows, archives, 'transfer').map(row => row.id), [1, 4]);
  assert.deepEqual(visibleOfficeRecords(rows, archives.map(row => ({ ...row, restored_at: '2026-11-10' })), 'transfer'), rows);
});

test('restoring points users to the original closed tab rather than reopening active processing', () => {
  assert.equal(restoredRecordTab({ kind: 'application', record: { status: 'completed' } }), 'Finalized');
  for (const status of ['cancelled', 'rejected']) assert.equal(restoredRecordTab({ kind: 'application', record: { status } }), 'Cancelled / Rejected');
  assert.equal(restoredRecordTab({ kind: 'transfer', record: { status: 'resolved' } }), 'Transfer Plots / Closed');
});
