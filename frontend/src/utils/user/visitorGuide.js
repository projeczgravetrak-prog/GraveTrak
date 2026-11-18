import { findPlanningSection, planningSectionName, resolvePlanningSections } from '../shared/maps/planningSections.js';
import { publicRecordCemetery } from './publicRecordLocation.js';

const titleFor = value => planningSectionName(value).replace(/^section\s+/i, 'Section ');
const guideGroup = title => /^Section\b/i.test(title) ? 0 : /^Cluster\b/i.test(title) ? 1 : 2;
const validCoordinate = point => Array.isArray(point) && point.length >= 2
  && point.slice(0, 2).every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;

function geometryPoints(geometry) {
  if (!['Polygon', 'MultiPolygon'].includes(geometry?.type)) return [];
  const points = [];
  const visit = coordinates => {
    if (!Array.isArray(coordinates)) return;
    if (typeof coordinates[0] === 'number') { if (validCoordinate(coordinates)) points.push(coordinates); }
    else coordinates.forEach(visit);
  };
  visit(geometry.coordinates);
  return points;
}

export function visitorSectionBounds(section) {
  const points = geometryPoints(section?.geometry);
  if (points.length < 3) return null;
  const latitudes = points.map(point => point[1]), longitudes = points.map(point => point[0]);
  const south = Math.min(...latitudes), north = Math.max(...latitudes);
  const west = Math.min(...longitudes), east = Math.max(...longitudes);
  return south < north && west < east ? [[south, west], [north, east]] : null;
}

export function buildVisitorSections(saved = [], oldFeatures = [], newFeatures = []) {
  return ['old', 'new'].flatMap(cemetery => resolvePlanningSections(saved, cemetery === 'old' ? oldFeatures : newFeatures, cemetery)
    .filter(section => visitorSectionBounds(section))
    .map(section => ({ ...section, cemetery, title: titleFor(section.properties.name),
      key: `${cemetery}:${section.id ?? section.properties.id ?? section.properties.name}` }))
    .sort((a, b) => guideGroup(a.title) - guideGroup(b.title)
      || a.title.localeCompare(b.title, 'en', { numeric: true })));
}

function insideRing(point, ring) {
  if (!Array.isArray(ring) || ring.length < 3 || !ring.every(validCoordinate)) return false;
  let inside = false;
  const [x, y] = point;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function visitorSectionAtPoint(sections, latlng) {
  const point = Array.isArray(latlng) ? [latlng[1], latlng[0]] : [latlng?.lng, latlng?.lat];
  if (!validCoordinate(point)) return null;
  return sections.find(section => {
    const geometry = section.geometry;
    const polygons = geometry?.type === 'MultiPolygon' ? geometry.coordinates : [geometry?.coordinates];
    return polygons.some(rings => Array.isArray(rings) && insideRing(point, rings[0])
      && !rings.slice(1).some(hole => insideRing(point, hole)));
  }) || null;
}

export function visitorSectionForRecord(sections, record) {
  if (!record) return null;
  const cemetery = publicRecordCemetery(record);
  const candidates = cemetery ? sections.filter(section => section.cemetery === cemetery) : sections;
  const named = record.section_name || record.section
    || String(record.grave_id || record.id || record.location || '').match(/(?:Section|Sec)\s+[A-Z]\b/i)?.[0];
  const point = record.latlng || [record.latitude, record.longitude];
  // Actual plot coordinates win over historical section labels (some legacy
  // New Cemetery plots retain A/B labels inside the N/O polygons).
  const located = visitorSectionAtPoint(candidates, point);
  if (located) return located;
  // Names repeat across cemeteries. Without a cemetery, geometry must establish
  // the location; a shared section name alone must never choose the first one.
  const section = cemetery && named ? findPlanningSection(candidates, named) : null;
  if (section) return section;
  return null;
}

export function focusVisitorSection(map, section, { mobile = false, sidebarOpen = true, animate = true } = {}) {
  const bounds = visitorSectionBounds(section);
  if (!map?.fitBounds || !bounds) return false;
  const size = map.getSize();
  map.stop?.();
  map.fitBounds(bounds, {
    paddingTopLeft: [!mobile && sidebarOpen ? Math.min(328, size.x * .4) : 24, mobile ? Math.min(200, size.y * .28) : 110],
    paddingBottomRight: [mobile ? 24 : 80, mobile ? Math.min(110, size.y * .2) : 40],
    maxZoom: 21, animate, duration: .7,
  });
  return true;
}

export function visitorOpeningHours(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'short',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const minutes = Number(values.hour) * 60 + Number(values.minute);
  return { visiting: minutes >= 360 && minutes < 1080,
    office: !['Sat', 'Sun'].includes(values.weekday) && minutes >= 480 && minutes < 1020 };
}
