// Read-only export for the landing illustration. Run with the local API running:
// node scripts/build-landing-maps.mjs [http://127.0.0.1:8000/api]
// Stores drawing geometry only; no burial records, names, or occupancy data.
import { readFile, writeFile } from 'node:fs/promises';
import { siteData } from '../src/data/cemeteryLayout.js';
import { planningSectionName } from '../src/utils/shared/maps/planningSections.js';
import { activePublicPaths } from '../src/utils/shared/maps/pedestrianRouting.js';
import { buildSavedSectionPlotFeatures, legacyTwoSidedCorners } from '../src/utils/shared/maps/savedSectionLayout.js';

const root = new URL('../', import.meta.url);
const api = (process.argv[2] || 'http://127.0.0.1:8000/api').replace(/\/$/, '');
async function get(resource) {
  const response = await fetch(`${api}/${resource}`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${resource}: HTTP ${response.status}`);
  return response.json();
}
const [saved, pathways, plots, newSource, publicSource] = await Promise.all([
  get('cemetery-sections/'), get('cemetery-pathways/'), get('burial-plots/?scope=active'),
  readFile(new URL('anothermap.json', root), 'utf8'),
  readFile(new URL('src/pages/PublicMapPage.jsx', root), 'utf8'),
]);
if (!Array.isArray(saved.features) || !Array.isArray(pathways.features) || !Array.isArray(plots)) {
  throw new Error('Unexpected map response; existing landing illustrations were not replaced.');
}
// Copy the existing public map paths without changing or importing that screen.
const pathSource = publicSource.match(/const pathwaysGeoJson =\s*(\{[\s\S]*?\n\});/);
if (!pathSource) throw new Error('Cannot locate the Old Cemetery source pathways.');
const oldPaths = JSON.parse(pathSource[1]).features;
const newLayout = JSON.parse(newSource);
const key = value => planningSectionName(value).toLowerCase();
const unique = features => [...new Map(features.map(f => [JSON.stringify(f.geometry), f])).values()];
const boundaryFeature = f => f.properties?.type === 'boundary' || f.properties?.name === 'boundary'
  || (f.geometry?.type === 'LineString' && !f.properties?.name && f.geometry.coordinates.length > 20);
const maps = {};

for (const cemetery of ['old', 'new']) {
  const source = cemetery === 'old' ? siteData.features : newLayout.features;
  const managed = saved.features.filter(f => f.properties.cemetery_code === cemetery);
  const suppressed = new Set(managed.flatMap(f => [key(f.properties.name), key(f.properties.legacy_source_name)]));
  for (const retired of saved.retired_sections || []) {
    if (retired.cemetery__code === cemetery) suppressed.add(key(retired.name));
  }
  const base = unique(source.filter(f => f.geometry?.type === 'Polygon' && !boundaryFeature(f)
    && !suppressed.has(key(f.properties?.name || f.properties?.id))));
  const sections = [...base, ...managed.filter(f => f.properties.is_active !== false && f.geometry?.type === 'Polygon')];
  const boundaries = source.filter(boundaryFeature);
  const paths = unique(activePublicPaths(cemetery === 'old' ? oldPaths : newLayout.features, pathways.features, cemetery));
  const entrance = cemetery === 'old' ? [121.619764, 13.939330] : [121.621159, 13.932708];
  const points = [...boundaries, ...sections, ...paths].flatMap(f => f.geometry.type === 'Polygon'
    ? f.geometry.coordinates.flat() : f.geometry.coordinates);
  const minX = Math.min(...points.map(p => p[0])), maxX = Math.max(...points.map(p => p[0]));
  const minY = Math.min(...points.map(p => p[1])), maxY = Math.max(...points.map(p => p[1]));
  const correction = Math.cos((minY + maxY) * Math.PI / 360);
  const width = (maxX - minX) * correction, height = maxY - minY;
  const scale = Math.min(660 / width, 640 / height);
  const project = ([x, y]) => [400 + ((x - minX) * correction - width / 2) * scale,
    400 - (y - minY - height / 2) * scale];
  const round = n => Number(n.toFixed(2));
  const line = (ring, close = true) => ring.map((p, i) => `${i ? 'L' : 'M'}${project(p).map(round).join(',')}`).join('') + (close ? 'Z' : '');
  const geometryPath = geometry => geometry.type === 'Polygon'
    ? geometry.coordinates.map(ring => line(ring)).join('') : line(geometry.coordinates, false);
  const exportedSections = sections.map(section => {
    const props = section.properties || {};
    const name = planningSectionName(props.name || props.id);
    let cells = buildSavedSectionPlotFeatures([section], plots).features;
    // The public map only subdivides legacy New Cemetery sections N/O.
    if (base.includes(section) && (cemetery === 'old' || ['section n', 'section o'].includes(key(name)))) {
      const columns = cemetery === 'old' ? 42 : 62;
      cells = Array.from({ length: 2 * columns }, (_, i) => ({ geometry: {
        type: 'Polygon', coordinates: [legacyTwoSidedCorners(section.geometry.coordinates[0], Math.floor(i / columns) + 1, i % columns + 1, columns)],
      } }));
    }
    const ring = section.geometry.coordinates[0];
    const vertices = ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
    const projected = vertices.map(project);
    const center = projected.reduce((sum, p) => [sum[0] + p[0] / projected.length, sum[1] + p[1] / projected.length], [0, 0]);
    // Put section and cluster labels on opposite ends so the Old Cemetery's
    // parallel cluster strip cannot obscure the section letters.
    const min = Math.min(...projected.map(p => p[0]));
    const max = Math.max(...projected.map(p => p[0]));
    const west = projected.filter(p => p[0] < min + 14);
    const east = projected.filter(p => p[0] > max - 14);
    const isThin = Math.abs(projected.reduce((a, p, i) => {
      const q = projected[(i + 1) % projected.length]; return a + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2) < 1600;
    const cluster = /^cluster\s/i.test(name);
    const label = !isThin ? center : cemetery === 'old' && !cluster
      ? [max + 12, east.reduce((sum, p) => sum + p[1] / east.length, 0)]
      : [min - 12, west.reduce((sum, p) => sum + p[1] / west.length, 0)];
    return { name, label: label.map(round), shortName: name.replace(/^New Section /i, 'N·').replace(/^Section /i, '').replace(/^cluster /i, 'C'),
      d: geometryPath(section.geometry), cells: cells.map(f => geometryPath(f.geometry)).join(''), cellCount: cells.length };
  });
  maps[cemetery] = {
    name: `${cemetery === 'old' ? 'Old' : 'New'} Public Cemetery`,
    boundary: boundaries.map(f => f.geometry.type === 'Polygon' ? geometryPath(f.geometry) : line(f.geometry.coordinates)).join(''),
    paths: paths.map(f => geometryPath(f.geometry)).join(''),
    sections: exportedSections,
    entrance: project(entrance).map(round),
    scaleBar: { meters: cemetery === 'old' ? 25 : 50, width: round((cemetery === 'old' ? 25 : 50) / 111320 * scale) },
  };
  console.log(`${cemetery}: ${sections.length} sections, ${paths.length} paths, ${exportedSections.reduce((n, s) => n + s.cellCount, 0)} mapped cells`);
}
await writeFile(new URL('src/data/landingCemeteryMaps.json', root), JSON.stringify(maps));
