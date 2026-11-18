import alignment from '../../../data/sectionAlignment.json' with { type: 'json' };

// A reversible drawing correction for the original hand-traced sections.
// Match the complete original ring: future drawings/edits must never be snapped
// automatically, and the original database geometry remains the source of truth.
const signature = geometry => geometry?.type === 'Polygon' ? JSON.stringify(geometry.coordinates) : '';
const before = new Map(alignment.entries.map(entry => [JSON.stringify(entry.before), entry]));
const after = new Map(alignment.entries.map(entry => [JSON.stringify(entry.after), entry]));

export function alignSectionGeometry(geometry) {
  if (!alignment.enabled) return geometry;
  const entry = before.get(signature(geometry));
  return entry ? { ...geometry, coordinates: structuredClone(entry.after) } : geometry;
}

export function alignSectionFeature(feature) {
  if (!feature || feature.properties?.is_active === false || feature.properties?.is_retired) return feature;
  const geometry = alignSectionGeometry(feature.geometry);
  return geometry === feature.geometry ? feature : { ...feature, geometry };
}

export function alignSectionCollection(collection) {
  return { ...collection, features: collection.features.map(alignSectionFeature) };
}

// Editing only a section's name/status/levels must not quietly persist the
// trial drawing or trigger a protected-boundary change. A genuinely redrawn
// boundary does not match this ring and passes through to normal validation.
export function sectionGeometryForSave(geometry) {
  if (!alignment.enabled) return geometry;
  const entry = after.get(signature(geometry));
  return entry ? { ...geometry, coordinates: structuredClone(entry.before) } : geometry;
}
