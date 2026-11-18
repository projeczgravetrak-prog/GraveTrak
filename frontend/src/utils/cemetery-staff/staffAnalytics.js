import { compareInventorySections } from '../shared/inventory/cpdoInventory.js';
import { SLOT_STATUSES, summarizeStaffInventory } from './staffDashboard.js';
import { buildMayorTrends } from '../shared/analytics/mayorAnalytics.js';
export { STAFF_SEX_FILTERS, STAFF_ANALYTICS_MONTHS, staffAgeAnalyticsYears, staffDeceasedAgeDistribution } from './staffAgeAnalytics.js';

const cemeteryOf = row => row.cemeteryMap || row.cemetery_map || row.cemetery_code || row.cemetery?.code || 'old';

export function staffFloorCapacity(slots, cemetery) {
  const floors = new Map();
  for (const slot of slots) {
    if (cemeteryOf(slot) !== cemetery) continue;
    const number = Number(slot.floor), floor = Number.isInteger(number) && number > 0 ? number : null;
    if (!floors.has(floor)) floors.set(floor, { floor, label: floor === null ? 'Unspecified' : `Floor ${floor}`, total: 0, ...Object.fromEntries(SLOT_STATUSES.map(status => [status, 0])) });
    const row = floors.get(floor), status = String(slot.status || '').toLowerCase();
    row.total++; row[SLOT_STATUSES.includes(status) ? status : 'other']++;
  }
  return [...floors.values()].sort((a, b) => (a.floor ?? Infinity) - (b.floor ?? Infinity));
}

export function staffAvailableSections(slots, cemetery, limit = 5) {
  return summarizeStaffInventory(slots, [], cemetery).sections.filter(row => row.available > 0)
    .sort((a, b) => b.available - a.available || compareInventorySections(a.name, b.name))
    .slice(0, limit);
}

export function staffBurialActivity(records, cemetery, months = 6, now = new Date()) {
  // Reuse Manila date validation, record deduplication and original burial
  // cemetery rules already used by the office's verified burial reporting.
  const trend = buildMayorTrends({ applications: [], burials: records, scope: cemetery, months, now });
  return { rows: trend.rows, total: trend.totals.burials, undated: trend.undatedBurials, today: trend.today };
}
