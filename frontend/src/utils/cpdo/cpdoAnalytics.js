export function inventoryPercentage(count, total) {
  return total ? Math.round(count / total * 1000) / 10 : 0;
}

export function summarizeCPDOInventory(rows) {
  const counts = { occupied: 0, available: 0, maintenance: 0, partial: 0, other: 0, total: rows.length, withOccupants: 0 };
  for (const row of rows) {
    const status = String(row.status || '').toLowerCase();
    counts[['occupied', 'available', 'maintenance', 'partial', 'other'].includes(status) ? status : 'other']++;
    // A stack can still contain occupants while one of its niches is under repair.
    if (row.kind === 'stack' ? row.counts.occupied > 0 : status === 'occupied') counts.withOccupants++;
  }
  counts.rate = inventoryPercentage(counts.occupied, counts.total);
  counts.withOccupantsRate = inventoryPercentage(counts.withOccupants, counts.total);
  return counts;
}
