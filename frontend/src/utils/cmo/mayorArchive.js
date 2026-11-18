export const closedApplication = record => ['completed', 'cancelled', 'rejected'].includes(record.status);
export const closedTransfer = record => record.kind === 'transfer' && ['resolved', 'cancelled'].includes(record.status);
export function visibleOfficeRecords(records, archives, kind) {
  const hidden = new Set(archives.filter(row => row.kind === kind && !row.restored_at).map(row => String(row.target_id)));
  // Active work is never hidden, even if stale archive metadata reaches the UI.
  const closed = kind === 'application' ? closedApplication : closedTransfer;
  return records.filter(record => !closed(record) || !hidden.has(String(record.id)));
}
export const restoredRecordTab = row => row.kind === 'transfer' ? 'Transfer Plots / Closed' : row.record.status === 'completed' ? 'Finalized' : 'Cancelled / Rejected';
