import { sectionGeometryForSave } from '../shared/maps/sectionAlignment.js';

// Match Leaflet's spherical distance radius. A local metric projection is
// sufficient for cemetery-sized footprints; these remain map estimates.
const EARTH_RADIUS = 6371000;
const RAD = Math.PI / 180;
const validPoint = p => Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every(Number.isFinite)
  && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

function ringPoints(ring) {
  if (!Array.isArray(ring) || !ring.every(validPoint)) return null;
  const points = ring.filter((p, i) => !i || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1]).map(p => p.slice(0, 2));
  if (points.length > 1 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop();
  return points.length >= 3 ? points : null;
}

function distance(a, b) {
  const h = Math.sin((b[1] - a[1]) * RAD / 2) ** 2
    + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2;
  const bounded = Math.max(0, Math.min(1, h));
  return EARTH_RADIUS * 2 * Math.atan2(Math.sqrt(bounded), Math.sqrt(1 - bounded));
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = source => {
    const result = [];
    for (const p of source) {
      while (result.length >= 2 && cross(result.at(-2), result.at(-1), p) <= 0) result.pop();
      result.push(p);
    }
    return result.slice(0, -1);
  };
  return [...chain(sorted), ...chain([...sorted].reverse())];
}

function boundingRectangle(points) {
  const outline = hull(points);
  let best = null;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], edge = Math.hypot(dx, dy);
    if (!edge) continue;
    const xs = outline.map(p => (p[0] * dx + p[1] * dy) / edge);
    const ys = outline.map(p => (-p[0] * dy + p[1] * dx) / edge);
    const x = Math.max(...xs) - Math.min(...xs), y = Math.max(...ys) - Math.min(...ys);
    const area = x * y, length = Math.max(x, y), width = Math.min(x, y);
    if (!best || area < best.area - 1e-7 || (Math.abs(area - best.area) <= 1e-7 && length + width < best.length + best.width)) best = { length, width, area };
  }
  return best;
}

function ringArea(points) {
  return Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0)) / 2;
}

export function sectionMeasurements(input) {
  // Reverse display-only alignment so measurements come from the persisted
  // coordinate geometry rather than a cosmetic correction of the drawing.
  const geometry = sectionGeometryForSave(input?.geometry || input);
  if (geometry?.type !== 'Polygon' || !Array.isArray(geometry.coordinates) || !geometry.coordinates.length) return null;
  const rings = geometry.coordinates.map(ringPoints);
  if (rings.some(ring => !ring)) return null;
  const outer = rings[0];
  const origin = outer.reduce((sum, p) => [sum[0] + p[0] / outer.length, sum[1] + p[1] / outer.length], [0, 0]);
  const scale = Math.cos(origin[1] * RAD);
  if (scale < 1e-8) return null;
  const projected = rings.map(ring => ring.map(p => [(p[0] - origin[0]) * RAD * EARTH_RADIUS * scale, (p[1] - origin[1]) * RAD * EARTH_RADIUS]));
  const area = ringArea(projected[0]) - projected.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0);
  const rectangle = boundingRectangle(projected[0]);
  if (!rectangle || area <= 1e-8 || rectangle.width <= 1e-8) return null;
  const edges = outer.map((p, index) => ({ side: index + 1, length: distance(p, outer[(index + 1) % outer.length]) }));
  return { length: rectangle.length, width: rectangle.width, area, perimeter: edges.reduce((sum, edge) => sum + edge.length, 0), edges };
}

export function formatSectionMeasurement(value, unit = 'm') {
  return Number.isFinite(value) && value >= 0 ? `${value.toLocaleString('en-PH', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${unit}` : 'Unavailable';
}

export function sectionMeasurementSummary(measurements) {
  return measurements ? `Approx. ${formatSectionMeasurement(measurements.length)} \u00d7 ${formatSectionMeasurement(measurements.width)} \u00b7 ${formatSectionMeasurement(measurements.area, 'm\u00b2')}` : '';
}
