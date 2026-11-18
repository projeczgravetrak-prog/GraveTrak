import { compareInventorySections } from '../shared/inventory/cpdoInventory.js';

export const PLANNING_PAGE_SIZE = 6;
export const planningItemKey = (item, kind) => kind === 'sections' ? String(item.properties?.name || '') : String(item.id || item.properties?.id);
export function planningBrowserItems(items, { kind, query = '', status = 'all' }) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(item => {
    const props = item.properties || {};
    const text = [props.name, props.zone_code, props.description, props.pathway_type].join(' ').toLowerCase();
    return props.is_active !== false && !props.is_retired && words.every(word => text.includes(word))
      && (kind !== 'sections' || status === 'all' || (props.status || 'active') === status);
  }).sort((a, b) => compareInventorySections(a.properties?.name, b.properties?.name));
}
