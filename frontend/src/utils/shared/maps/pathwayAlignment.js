import alignment from '../../../data/pathwayAlignment.json' with { type: 'json' };

// Trial corrections match complete original lines. Future pathway edits pass
// through unchanged; source/database coordinates remain available for revert.
const signature = geometry => geometry?.type === 'LineString' ? JSON.stringify(geometry.coordinates) : '';
const before = new Map(alignment.entries.map(entry => [JSON.stringify(entry.before), entry]));
const after = new Map(alignment.entries.map(entry => [JSON.stringify(entry.after), entry]));

export function alignPathwayFeature(feature) {
  if (!alignment.enabled || feature?.properties?.is_active === false) return feature;
  const entry = before.get(signature(feature?.geometry));
  return entry ? { ...feature, geometry: { ...feature.geometry, coordinates: structuredClone(entry.after) } } : feature;
}

export function alignPathwayCollection(collection) {
  return { ...collection, features: collection.features.map(alignPathwayFeature) };
}

// CPDO edits the stored source drawing rather than the public presentation.
export function originalPathwayFeature(feature) {
  const entry = after.get(signature(feature?.geometry));
  return entry ? { ...feature, geometry: { ...feature.geometry, coordinates: structuredClone(entry.before) } } : feature;
}

export function pathwayGeometryForSave(geometry) {
  if (!alignment.enabled) return geometry;
  const entry = after.get(signature(geometry));
  return entry ? { ...geometry, coordinates: structuredClone(entry.before) } : geometry;
}
