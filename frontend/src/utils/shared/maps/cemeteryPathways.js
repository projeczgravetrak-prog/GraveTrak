import { buildPathwayJoinFeatures } from './mapGeometry.js';
import { PUBLIC_PATH_JOIN_TOLERANCE_METERS, activePublicPaths } from './pedestrianRouting.js';

export const PATHWAY_EDGE_COLOR = '#b0b7af';
export const PATHWAY_SURFACE_COLOR = '#faf9f3';

// One bounded cartographic width keeps the network coherent at junctions.
// Stored metre widths remain available in pathway details; they do not expand
// the map strokes into oversized pavement patches at close zoom.
export function pathwayWeights(_feature, zoom) {
  const level = Number.isFinite(zoom) ? zoom : 19;
  const inner = Math.max(2, Math.min(10, 2 + (level - 17) * 1.5));
  return { inner, outer: inner + 1.2 };
}

export function pathwayDrawingFeatures(features) {
  const active = features.filter(feature => feature.geometry?.type === 'LineString' && feature.properties?.is_active !== false);
  const unique = [...new Map(active.map(feature => [JSON.stringify(feature.geometry.coordinates), feature])).values()];
  const joins = buildPathwayJoinFeatures(unique, PUBLIC_PATH_JOIN_TOLERANCE_METERS);
  return [...unique, ...joins.features];
}

// Retain the original legacy indices used by CPDO's Pathways sidebar, including
// indices hidden by saved replacements. This also shares the routing geometry.
export function officePathwayFeatures(legacy, saved, cemetery) {
  const tagged = legacy.map((feature, index) => ({ ...feature, properties: {
    ...feature.properties, _pathwayKey: `legacy-path-${cemetery}-${cemetery === 'old' ? index : feature.id || index}`,
    _pathwayLabel: `Existing Pathway ${index + 1}`,
  } }));
  return activePublicPaths(tagged, saved, cemetery);
}

export function renderCemeteryPathways(L, map, features, { group, renderer, pane = 'cemeteryPathwaysPane', onEachFeature } = {}) {
  if (!map.getPane(pane)) map.createPane(pane);
  // Paved areas sit beneath graves and section outlines. A large zoomed-in
  // walkway must never cover a grave or capture a section's interior click.
  map.getPane(pane).style.zIndex = '390';
  const network = { type: 'FeatureCollection', features: pathwayDrawingFeatures(features) };
  const pathRenderer = renderer || L.svg({ pane });
  const style = (feature, edge) => ({
    color: edge ? PATHWAY_EDGE_COLOR : PATHWAY_SURFACE_COLOR,
    weight: pathwayWeights(feature, map.getZoom())[edge ? 'outer' : 'inner'],
    opacity: 1, lineCap: 'round', lineJoin: 'round', dashArray: null,
  });
  const common = { renderer: pathRenderer, pane, smoothFactor: 0 };
  // All curbs first, then all paved surfaces: T junctions are continuous, with
  // no overlapping dark end caps or dashed vehicle-road center lines.
  const outlines = L.geoJSON(network, { ...common, style: feature => style(feature, true), interactive: false }).addTo(group);
  const cores = L.geoJSON(network, { ...common, style: feature => style(feature, false), onEachFeature: (feature, layer) => {
    if (feature.properties?.pathway_join) { layer.options.interactive = false; return; }
    onEachFeature?.(feature, layer);
  } }).addTo(group);
  const refresh = () => {
    outlines.setStyle(feature => style(feature, true));
    cores.setStyle(feature => style(feature, false));
  };
  const dispose = () => map.off('zoomend', refresh);
  map.on('zoomend', refresh);
  map.once('unload', dispose);
  return { outlines, cores, dispose };
}
