import { distanceMeters, validPoint } from '../shared/maps/pedestrianRouting.js';

function pointToSegment(point, a, b) {
  const scale = Math.cos(point[0] * Math.PI / 180);
  const dx = (b[1] - a[1]) * scale, dy = b[0] - a[0];
  const squared = dx * dx + dy * dy;
  const t = squared ? Math.max(0, Math.min(1, ((point[1] - a[1]) * scale * dx + (point[0] - a[0]) * dy) / squared)) : 0;
  return distanceMeters(point, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
}

// Place the label where the two routes separate. With one route, use its
// midpoint by walking distance, rather than the midpoint of its bounding box.
export function routeCalloutPoint(points, otherPoints = []) {
  if (!points?.length || !points.every(validPoint)) return null;
  let total = 0;
  const lengths = points.slice(1).map((point, index) => { const length = distanceMeters(points[index], point); total += length; return length; });
  let walked = 0, midpoint = points[0];
  for (let i = 0; i < lengths.length; i++) {
    if (walked + lengths[i] >= total / 2) {
      const t = lengths[i] ? (total / 2 - walked) / lengths[i] : 0;
      midpoint = [points[i][0] + t * (points[i + 1][0] - points[i][0]), points[i][1] + t * (points[i + 1][1] - points[i][1])]; break;
    }
    walked += lengths[i];
  }
  if (otherPoints.length < 2) return midpoint;
  let best = midpoint, bestGap = -1, bestCenterDistance = Infinity;
  const stride = Math.max(1, Math.ceil(lengths.length / 160));
  for (let i = 0; i < lengths.length; i += stride) {
    const point = [(points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2];
    let gap = Infinity;
    for (let j = 1; j < otherPoints.length; j++) gap = Math.min(gap, pointToSegment(point, otherPoints[j - 1], otherPoints[j]));
    const centerDistance = distanceMeters(point, midpoint);
    if (gap > bestGap + .1 || (Math.abs(gap - bestGap) <= .1 && centerDistance < bestCenterDistance)) {
      best = point; bestGap = gap; bestCenterDistance = centerDistance;
    }
  }
  return best;
}

export function distinctRoute(points, otherPoints, minimumSeparation = 5) {
  const point = routeCalloutPoint(points, otherPoints);
  if (!point || otherPoints.length < 2) return false;
  let gap = Infinity;
  for (let i = 1; i < otherPoints.length; i++) gap = Math.min(gap, pointToSegment(point, otherPoints[i - 1], otherPoints[i]));
  return gap >= minimumSeparation;
}

// Keep road and cemetery segments separate so a service snapping gap is never
// silently drawn as another verified road. Prefer a road alternative outside.
export function combineWalkingRoutes(internal, external = null) {
  const full = (path, road, labelPoints) => {
    const segments = road ? [road.points, path.points] : [path.points];
    return { ...path, segments, points: segments.flat(), distance: path.distance + (road?.distance || 0), labelPoints,
      external: Boolean(road) };
  };
  const hasRoadAlternative = Boolean(external?.alternative);
  const main = full(internal.main, external, hasRoadAlternative ? external.points : internal.main.points);
  const alternative = hasRoadAlternative
    ? full(internal.main, external.alternative, external.alternative.points)
    : internal.alternative ? full(internal.alternative, external, internal.alternative.points) : null;
  return { main, alternative, alternativeScope: alternative ? (hasRoadAlternative ? 'road' : 'cemetery') : null };
}
