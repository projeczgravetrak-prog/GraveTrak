import { compareInventorySections } from './cpdoInventory.js';

export const NICHE_RECORDS_PAGE_SIZE = 10;
export const NICHE_RECORD_STATUSES = ['available', 'occupied', 'reserved', 'maintenance'];
export const emptyNicheRecordView = () => ({ query: '', section: '', floor: '', status: '', sort: 'location', page: 1, more: false });

export function nicheRecordCounts(slots, cemetery) {
  const counts = { total: 0, available: 0, occupied: 0, reserved: 0, maintenance: 0 };
  for (const slot of slots) {
    if (slot.cemeteryMap !== cemetery) continue;
    counts.total++;
    if (NICHE_RECORD_STATUSES.includes(slot.status)) counts[slot.status]++;
  }
  return counts;
}

export function selectNicheRecords(slots, { cemetery, query = '', section = '', floor = '', status = '', sort = 'location' }, nameForSort = slot => slot.name || '') {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return slots.filter(slot => {
    if (slot.cemeteryMap !== cemetery || section && slot.section !== section
      || floor && Number(slot.floor) !== Number(floor) || status && slot.status !== status) return false;
    const text = `${slot.id} ${slot.name || ''} ${slot.section} floor ${slot.floor} column ${slot.col} slot ${Number(slot.slot_index || 1) === 2 ? 'B' : 'A'}`.toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a, b) => {
    if (sort !== 'location') {
      const names = nameForSort(a).localeCompare(nameForSort(b), undefined, { sensitivity: 'base' });
      if (names) return sort === 'name-desc' ? -names : names;
    }
    return compareInventorySections(a.section, b.section) || Number(a.floor) - Number(b.floor)
      || Number(a.col) - Number(b.col) || Number(a.slot_index || 1) - Number(b.slot_index || 1);
  });
}
