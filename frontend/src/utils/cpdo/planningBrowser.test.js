import test from 'node:test';
import assert from 'node:assert/strict';
import { planningBrowserItems, PLANNING_PAGE_SIZE } from './planningBrowser.js';
const zone = (name, extra = {}) => ({ id: name, properties: { name, status: 'active', is_active: true, ...extra } });

test('all sections and eleven clusters survive six-item pagination in natural order', () => {
  const source = [...Array.from({ length: 11 }, (_, i) => zone(`cluster ${11 - i}`)), ...Array.from({ length: 18 }, (_, i) => zone(`Section ${String.fromCharCode(82 - i)}`))];
  const sorted = planningBrowserItems(source, { kind: 'sections' });
  const pages = Array.from({ length: Math.ceil(sorted.length / PLANNING_PAGE_SIZE) }, (_, i) => sorted.slice(i * PLANNING_PAGE_SIZE, (i + 1) * PLANNING_PAGE_SIZE));
  assert.equal(pages.length, 5);
  assert.deepEqual(pages.flat().map(z => z.properties.name), [...Array.from({ length: 18 }, (_, i) => `Section ${String.fromCharCode(65 + i)}`), ...Array.from({ length: 11 }, (_, i) => `cluster ${i + 1}`)]);
  assert.equal(source[0].properties.name, 'cluster 11');
});

test('search combines words and codes, status filter excludes archived and retired sections', () => {
  const rows = [zone('Cluster 1', { zone_code: 'OLD-C1' }), zone('Cluster 11', { status: 'maintenance' }), zone('Cluster 2', { is_active: false }), zone('Cluster 3', { is_retired: true })];
  assert.deepEqual(planningBrowserItems(rows, { kind: 'sections', query: 'OLD c1' }).map(z => z.id), ['Cluster 1']);
  assert.deepEqual(planningBrowserItems(rows, { kind: 'sections', query: 'cluster', status: 'maintenance' }).map(z => z.id), ['Cluster 11']);
  assert.equal(planningBrowserItems(rows, { kind: 'sections' }).length, 2);
});

test('pathways search by name and type without section-status restrictions', () => {
  const paths = [zone('Path 11', { pathway_type: 'road' }), zone('Path 2', { pathway_type: 'walkway' }), zone('Path 1', { pathway_type: 'walkway' })];
  assert.deepEqual(planningBrowserItems(paths, { kind: 'pathways', query: 'walkway', status: 'planned' }).map(p => p.id), ['Path 1', 'Path 2']);
});
