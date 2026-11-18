import { buildSavedSectionPlotFeatures, legacyTwoSidedCorners } from '../shared/maps/savedSectionLayout.js';
import { findPlanningSection, planningSectionName, resolvePlanningSections } from '../shared/maps/planningSections.js';
import { distanceMeters, validPoint } from '../shared/maps/pedestrianRouting.js';
import { CEMETERY_CENTER } from '../../data/data.js';

const NEW_CENTER = [13.931237218126718, 121.62076352291137];
const sectionKey = name => planningSectionName(name).toLowerCase();
const pointFor = record => {
  const raw = record.latlng || record.loc || [record.latitude, record.longitude];
  const values = Array.isArray(raw) ? raw.slice(0, 2) : [raw?.lat, raw?.lng];
  if (values.length !== 2 || values.some(value => value == null || String(value).trim() === '')) return null;
  const point = values.map(Number);
  return validPoint(point) ? point : null;
};
export function publicRecordCemetery(record) {
  for (const value of [record?.cemetery_map, record?.cemetery_code, record?.cemetery?.code, record?.cemeteryMap, record?.cemetery]) {
    if (value === 'old' || value === 'new') return value;
  }
  return String(record?.grave_id || record?.id || '').match(/-(old|new)(?:-|$)/i)?.[1]?.toLowerCase() || null;
}
const recordId = record => String(record.grave_id || record.id || record.plot_id || '');
const columnFor = record => {
  const idColumn = String(record.grave_id || record.id || '').match(/-C(\d+)(?:-|$)/i)?.[1];
  return Number((record.isPlotStack && !record.isGroundPlotStack ? idColumn : null) || record.col || record.column || idColumn);
};
const nameFor = record => record.section_name || record.section || String(record.grave_id || record.id || '').split('-C')[0].replace(/-(old|new)(?:-F\d+)?$/i, '');
const columnKey = (cemetery, section, column) => JSON.stringify([cemetery, sectionKey(section), column]);

// Coordinate lookup uses the same saved cell geometry as the public map.
// Cemetery is part of every key: Section A/Column 1 exists in both cemeteries.
export function buildPublicLocationIndex({ sections = [], plots = [], oldFeatures = [], newFeatures = [] } = {}) {
  const catalogue = {
    old: resolvePlanningSections(sections, oldFeatures, 'old'),
    new: resolvePlanningSections(sections, newFeatures, 'new'),
  };
  const byPlot = new Map(), byColumn = new Map();
  for (const feature of buildSavedSectionPlotFeatures(sections, plots).features) {
    const p = feature.properties, cemetery = p.cemetery_code || 'old', coords = p.rendered_center;
    for (const id of [p.plot_id, p.legacy_plot_id]) if (id) byPlot.set(`${cemetery}:${id}`, coords);
    const column = Number(p.niche_column || p.plot_number);
    if (column > 0) byColumn.set(columnKey(cemetery, p.section_name, column), coords);
  }
  return (record, cemetery) => {
    if (!catalogue[cemetery]) return null;
    const plot = byPlot.get(`${cemetery}:${record.plot_id || recordId(record)}`);
    if (plot) return plot;
    const section = findPlanningSection(catalogue[cemetery], nameFor(record));
    const column = columnFor(record);
    if (section && column > 0) {
      const mapped = byColumn.get(columnKey(cemetery, section.properties.name, column));
      if (mapped) return mapped;
      // Original map columns have a verified two-sided layout. This fallback
      // never borrows the other cemetery's geometry or assigns a cemetery center.
      const vertices = section.geometry?.coordinates?.[0]?.slice(0, -1), columns = cemetery === 'new' ? 62 : 42;
      if (section.isLegacySidebar && vertices?.length === 4 && column <= columns * 2) {
        const corners = legacyTwoSidedCorners(vertices, column > columns ? 2 : 1, (column - 1) % columns + 1, columns);
        return [corners.reduce((sum, p) => sum + p[1], 0) / corners.length, corners.reduce((sum, p) => sum + p[0], 0) / corners.length];
      }
    }
    return null;
  };
}

export function createPublicRecordResolver(records, locationFor) {
  const byId = new Map();
  for (const record of records) {
    for (const id of new Set([recordId(record), String(record.id || '')])) {
      if (!id) continue;
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(record);
    }
  }
  return input => {
    if (!input) return null;
    let cemetery = publicRecordCemetery(input);
    const matchingId = byId.get(recordId(input)) || [];
    const candidates = matchingId.filter(row => !cemetery || publicRecordCemetery(row) === cemetery);
    if (!cemetery && candidates.length > 1) return { ...input, latlng: null };
    const current = candidates.length === 1 ? candidates[0] : matchingId.length === 1 ? matchingId[0] : null;
    const record = current ? { ...input, ...current } : input;
    cemetery = publicRecordCemetery(current) || cemetery;
    const existing = pointFor(record);
    if (!cemetery && existing) cemetery = distanceMeters(existing, NEW_CENTER) < distanceMeters(existing, CEMETERY_CENTER) ? 'new' : 'old';
    const mapped = locationFor(record, cemetery);
    // Niche coordinates from stale search/saved entries cannot override the
    // current cemetery-scoped layout. A missing mapping stays explicitly missing.
    const isNiche = record._isCol || Number(record.floor) > 0;
    const coords = mapped || (!isNiche ? existing : null);
    return { ...record, cemeteryMap: cemetery, cemetery_map: cemetery, latlng: coords };
  };
}
