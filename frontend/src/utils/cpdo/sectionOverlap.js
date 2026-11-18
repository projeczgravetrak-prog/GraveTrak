import { planningSectionName, resolvePlanningSections } from '../shared/maps/planningSections.js';

const EPSILON = 1e-12;

function ringsOf(geometry) {
  if (geometry?.type !== 'Polygon' || !Array.isArray(geometry.coordinates)) return [];
  const result = [];
  for (const ring of geometry.coordinates) {
    if (!Array.isArray(ring) || ring.length < 3 || ring.some(p => !Array.isArray(p) || p.length < 2 || !p.slice(0, 2).every(Number.isFinite))) return [];
    const points = ring.map(p => p.slice(0, 2));
    const first = points[0], last = points.at(-1);
    result.push(first[0] === last[0] && first[1] === last[1] ? points : [...points, [...first]]);
  }
  return result;
}

function intervals(rings, y) {
  const xs = [];
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
  }
  xs.sort((a, b) => a - b);
  return xs.filter((_, i) => i % 2 === 0 && i + 1 < xs.length).map((x, i) => [x, xs[i * 2 + 1]]);
}

// Scan bands split at vertices and edge crossings. A shared edge or corner
// has no interior interval in common; containment and identical rings do.
export function polygonsOverlap(first, second) {
  const left = ringsOf(first), right = ringsOf(second);
  if (!left.length || !right.length) return false;
  const ys = new Set([...left, ...right].flatMap(ring => ring.map(p => p[1])));
  const edges = rings => rings.flatMap(ring => ring.slice(1).map((p, i) => [ring[i], p]));
  for (const [a, b] of edges(left)) for (const [c, d] of edges(right)) {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
    const denominator = rx * sy - ry * sx;
    if (denominator === 0) continue;
    const qx = c[0] - a[0], qy = c[1] - a[1];
    const t = (qx * sy - qy * sx) / denominator, u = (qx * ry - qy * rx) / denominator;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) ys.add(a[1] + t * ry);
  }
  const levels = [...ys].sort((a, b) => a - b);
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] - levels[i - 1] <= EPSILON) continue;
    const y = (levels[i] + levels[i - 1]) / 2;
    for (const [a, b] of intervals(left, y)) for (const [c, d] of intervals(right, y)) {
      if (Math.min(b, d) - Math.max(a, c) > EPSILON) return true;
    }
  }
  return false;
}

export function findSectionGeometryConflict(geometry, savedSections, mapFeatures, { cemetery, excludeId, legacySourceName } = {}) {
  const saved = savedSections.filter(section => {
    const props = section.properties || section;
    return !props.is_retired && (props.cemetery_code || 'old') === cemetery;
  });
  const originals = resolvePlanningSections(savedSections, mapFeatures, cemetery).filter(section => section.isLegacySidebar);
  return [...saved, ...originals].find(section => {
    const props = section.properties || section;
    if (excludeId != null && String(section.id || props.id) === String(excludeId)) return false;
    if (section.isLegacySidebar && legacySourceName && planningSectionName(props.name).toLowerCase() === planningSectionName(legacySourceName).toLowerCase()) return false;
    return polygonsOverlap(geometry, section.geometry);
  });
}

export function sectionOverlapMessage(conflict) {
  if (!conflict) return '';
  const props = conflict.properties || conflict;
  return `This boundary overlaps "${props.name || 'an existing section'}"${props.is_active === false ? ' (archived)' : ''}. Move or redraw it in an unused area. Sections may share an edge but cannot occupy the same area.`;
}
