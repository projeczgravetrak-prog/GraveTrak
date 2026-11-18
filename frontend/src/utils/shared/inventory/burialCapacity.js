export function occupancyBucket(item) {
  if (item.status === 'maintenance') return 'maintenance';
  if (item.status === 'available') return 'available';
  if (item.burial_verification === 'confirmed') return 'confirmed';
  if (item.burial_verification === 'reserved' || item.status === 'reserved') return 'reserved';
  return 'unverified';
}

export function burialCapacity(items) {
  const counts = { total: 0, available: 0, reserved: 0, confirmed: 0, unverified: 0, maintenance: 0 };
  for (const item of items) { counts.total++; counts[occupancyBucket(item)]++; }
  return counts;
}

export function monthlyConfirmedBurials(records, cemetery, year) {
  const months = Array(12).fill(0);
  for (const row of records) {
    const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(row.actual_burial_date || '');
    if (row.verification !== 'confirmed' || !match || Number(match[1]) !== year || (row.burial_cemetery || row.cemetery) !== cemetery) continue;
    const month = Number(match[2]);
    if (month >= 1 && month <= 12) months[month - 1]++;
  }
  return months;
}
