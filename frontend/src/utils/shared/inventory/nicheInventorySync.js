// Inventory belongs in the API. Persist only a small cross-tab invalidation signal.
export const NICHE_INVENTORY_SIGNAL = 'gravetrak_niche_inventory_updated';
export const LEGACY_NICHE_CACHE = 'gravetrak_columbarium';

export function retireNicheInventoryCache() {
  try { localStorage.removeItem(LEGACY_NICHE_CACHE); } catch { /* Storage may be blocked by the browser. */ }
}

export function announceNicheInventoryChange() {
  retireNicheInventoryCache();
  try {
    localStorage.setItem(NICHE_INVENTORY_SIGNAL, `${Date.now()}:${Math.random()}`);
  } catch { /* A saved server mutation must not fail because browser storage is full. */ }
}

export function isNicheInventoryChange(event) {
  return event.key === NICHE_INVENTORY_SIGNAL || event.key === LEGACY_NICHE_CACHE;
}
