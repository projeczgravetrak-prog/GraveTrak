import test from 'node:test';
import assert from 'node:assert/strict';
import { retireNicheInventoryCache, announceNicheInventoryChange, isNicheInventoryChange, NICHE_INVENTORY_SIGNAL, LEGACY_NICHE_CACHE } from './nicheInventorySync.js';

test('retires only obsolete inventory; login and other local data survive', () => {
  const data = new Map([[LEGACY_NICHE_CACHE, 'large inventory'], ['authToken', 'keep'], ['gravetrak_audit_logs', 'keep logs']]);
  globalThis.localStorage = { removeItem: key => data.delete(key), setItem: (key, value) => data.set(key, value) };
  retireNicheInventoryCache();
  assert.equal(data.has(LEGACY_NICHE_CACHE), false);
  assert.equal(data.get('authToken'), 'keep');
  assert.equal(data.get('gravetrak_audit_logs'), 'keep logs');
  announceNicheInventoryChange();
  assert.ok(data.get(NICHE_INVENTORY_SIGNAL).length < 100);
  assert.equal(data.has(LEGACY_NICHE_CACHE), false);
  delete globalThis.localStorage;
});

test('full or blocked browser storage cannot turn a saved API mutation into a failure', () => {
  globalThis.localStorage = { removeItem() { throw new Error('blocked'); }, setItem() { throw new DOMException('Full', 'QuotaExceededError'); } };
  assert.doesNotThrow(() => retireNicheInventoryCache());
  assert.doesNotThrow(() => announceNicheInventoryChange());
  delete globalThis.localStorage;
});

test('cross-tab events request fresh inventory for both old and current versions', () => {
  assert.equal(isNicheInventoryChange({ key: NICHE_INVENTORY_SIGNAL }), true);
  assert.equal(isNicheInventoryChange({ key: LEGACY_NICHE_CACHE }), true);
  assert.equal(isNicheInventoryChange({ key: 'authToken' }), false);
});
