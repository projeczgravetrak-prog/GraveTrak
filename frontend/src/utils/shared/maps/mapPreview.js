export const MAP_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const SATELLITE_TILE_URL = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false';

// Public map samples share their providers with the actual basemap layers.
export function basemapPreview(name, center, zoom = 16) {
  const lat = Array.isArray(center) ? center[0] : center?.lat;
  const lng = Array.isArray(center) ? center[1] : center?.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const scale = 2 ** zoom;
  const latitude = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  const x = (lng + 180) / 360 * scale;
  const y = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 * scale;
  return {
    url: (name === 'satellite' ? SATELLITE_TILE_URL : MAP_TILE_URL)
      .replace('{z}', zoom).replace('{x}', Math.floor(x)).replace('{y}', Math.floor(y)),
    // Keep the cemetery's position in view when a square tile is cropped.
    position: `${((x % 1) * 100).toFixed(2)}% ${((y % 1) * 100).toFixed(2)}%`,
  };
}
