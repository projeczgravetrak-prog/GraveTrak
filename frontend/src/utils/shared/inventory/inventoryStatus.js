// The persisted API value remains compatible with existing assignments.
// This state means an assigned location awaiting actual burial confirmation.
export const ASSIGNED_STATUS_LABEL = 'Assigned — Awaiting Burial';

export function inventoryStatusLabel(status, compact = false) {
  if (status === 'reserved') return compact ? 'Awaiting burial' : ASSIGNED_STATUS_LABEL;
  if (!status) return 'Not recorded';
  return String(status).charAt(0).toUpperCase() + String(status).slice(1);
}
