import { distanceMeters, validPoint } from '../shared/maps/pedestrianRouting.js';

// This suggests a visual check; GPS cannot identify a specific niche/level.
// Two fresh, accurate fixes must remain near the actual grave pin, rather
// than just the mapped walkway endpoint. Emit once per navigation session.
export function createArrivalDetector(destination, { now = Date.now, radius = 10, maxAccuracy = 15, dwell = 3000, maxAge = 10000, maxGap = 15000 } = {}) {
  let firstAt = null, lastAt = null, fixes = 0, notified = false, disposed = false;
  const resetPending = () => { firstAt = null; lastAt = null; fixes = 0; };
  return {
    resetPending,
    push(position) {
      if (disposed || notified || !validPoint(destination)) return null;
      const { latitude, longitude, accuracy } = position?.coords || {};
      const timestamp = position?.timestamp, age = now() - timestamp;
      if (!validPoint([latitude, longitude]) || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > maxAccuracy
        || !Number.isFinite(timestamp) || age > maxAge || age < -1000) { resetPending(); return null; }
      if (lastAt !== null && timestamp <= lastAt) return null;
      const distance = distanceMeters([latitude, longitude], destination);
      if (distance > radius) { resetPending(); return null; }
      if (lastAt !== null && timestamp - lastAt > maxGap) resetPending();
      if (firstAt === null) firstAt = timestamp;
      lastAt = timestamp; fixes++;
      if (fixes < 2 || timestamp - firstAt < dwell) return null;
      notified = true;
      return { distance, accuracy };
    },
    dispose() { disposed = true; resetPending(); },
  };
}
