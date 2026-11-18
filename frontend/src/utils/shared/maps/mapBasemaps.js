import L from 'leaflet';
import { basemapPreview, MAP_TILE_URL, SATELLITE_TILE_URL } from './mapPreview.js';

const TILE_OPTIONS = {
  maxNativeZoom: 19,
  maxZoom: 24,
  updateWhenIdle: true,
  updateWhenZooming: false,
  keepBuffer: 1,
};

let nextPickerId = 0;

export function addBasemapControl(map, { initialBasemap = 'map', onChange, mountTarget, previewTiles = false, collapsible = false } = {}) {
  const layers = {};
  const buttons = {};
  let activeBasemap = null;
  let disposed = false;
  let loadedTiles = 0;
  let failedTiles = 0;
  let fallbackTimer = null;
  let status;
  let container, picker, toggle, toggleImage, toggleCaption, expanded = false;
  const samples = {};
  const compact = previewTiles && collapsible;
  const setExpanded = (value, restoreFocus = false) => {
    if (!compact || disposed) return;
    expanded = value;
    picker.hidden = !value;
    toggle.setAttribute('aria-expanded', String(value));
    if (value) buttons[activeBasemap]?.focus({ preventScroll: true });
    else if (restoreFocus) toggle.focus({ preventScroll: true });
  };
  const outside = event => { if (expanded && !container.contains(event.target)) setExpanded(false); };
  const escape = event => {
    if (expanded && event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault(); setExpanded(false, true);
    }
  };
  const closeFromMap = () => setExpanded(false);

  const getLayer = (name) => {
    if (layers[name]) return layers[name];
    if (name === 'satellite') {
      const layer = L.tileLayer(SATELLITE_TILE_URL, {
        ...TILE_OPTIONS,
        // Both cemetery locations have real imagery through zoom 18. Beyond
        // that, scale existing tiles while grave overlays remain fully zoomable.
        maxNativeZoom: 18,
        className: 'gravetrak-satellite-tiles',
        attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, Vantor, Earthstar Geographics, and the GIS User Community',
      });
      layer.on('loading', () => { loadedTiles = 0; failedTiles = 0; });
      layer.on('tileload', () => { loadedTiles += 1; });
      layer.on('tileerror', () => { failedTiles += 1; });
      layer.on('load', () => {
        if (!disposed && activeBasemap === 'satellite' && failedTiles > 0 && loadedTiles === 0) {
          // Leaflet still finishes its tile bookkeeping after firing load.
          // Switch on the next task so removing the layer cannot interrupt it.
          clearTimeout(fallbackTimer);
          fallbackTimer = setTimeout(() => {
            fallbackTimer = null;
            if (!disposed && activeBasemap === 'satellite' && failedTiles > 0 && loadedTiles === 0) {
              selectBasemap('map', 'Satellite unavailable. Showing Map.');
            }
          }, 0);
        }
      });
      layers[name] = layer;
    } else {
      layers[name] = L.tileLayer(MAP_TILE_URL, {
        ...TILE_OPTIONS,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      });
    }
    return layers[name];
  };

  function selectBasemap(name, message = '') {
    if (disposed || (name !== 'map' && name !== 'satellite')) return;
    if (status) {
      status.textContent = message;
      status.hidden = !message;
    }
    if (activeBasemap === name) return;
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
    const nextLayer = getLayer(name);
    if (activeBasemap) map.removeLayer(layers[activeBasemap]);
    activeBasemap = name;
    nextLayer.addTo(map);
    Object.entries(buttons).forEach(([key, button]) => {
      button.setAttribute('aria-pressed', String(key === name));
    });
    if (compact) {
      const sample = samples[name];
      toggleImage.hidden = !sample;
      if (sample) { toggleImage.src = sample.url; toggleImage.style.objectPosition = sample.position; }
      toggleCaption.textContent = name === 'satellite' ? 'Satellite' : 'Map';
      toggle.setAttribute('aria-label', `Map style: ${toggleCaption.textContent}. Choose Map or Satellite background`);
    }
    onChange?.(name);
    map.fire('baselayerchange', { name: name === 'satellite' ? 'Satellite' : 'Map', layer: nextLayer });
  }

  const BasemapControl = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      container = L.DomUtil.create('div', `leaflet-basemap-control${previewTiles ? ' is-preview' : ''}${compact ? ' is-collapsible' : ''}`);
      let optionsContainer = container;
      if (compact) {
        const pickerId = `basemap-picker-${++nextPickerId}`;
        toggle = L.DomUtil.create('button', 'leaflet-basemap-toggle', container);
        toggle.type = 'button'; toggle.title = 'Choose map style';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-controls', pickerId);
        toggle.setAttribute('aria-haspopup', 'dialog');
        toggleImage = L.DomUtil.create('img', 'leaflet-basemap-preview', toggle);
        toggleImage.alt = ''; toggleImage.draggable = false;
        toggleImage.addEventListener('error', () => { toggleImage.hidden = true; });
        toggleCaption = L.DomUtil.create('span', 'leaflet-basemap-caption', toggle);
        picker = L.DomUtil.create('div', 'leaflet-basemap-popover', container);
        picker.setAttribute('id', pickerId);
        picker.setAttribute('role', 'dialog'); picker.setAttribute('aria-label', 'Choose map style');
        picker.hidden = true;
        optionsContainer = picker;
        toggle.addEventListener('click', () => setExpanded(!expanded));
      }
      if (previewTiles) {
        const heading = L.DomUtil.create('div', 'leaflet-basemap-heading', optionsContainer);
        heading.textContent = 'Map style';
      }
      const choices = L.DomUtil.create('div', 'leaflet-basemap-choices', optionsContainer);
      choices.setAttribute('role', 'group');
      choices.setAttribute('aria-label', 'Map background');
      ['map', 'satellite'].forEach(name => {
        const button = L.DomUtil.create('button', 'leaflet-basemap-button', choices);
        button.type = 'button';
        const label = name === 'satellite' ? 'Satellite' : 'Map';
        if (previewTiles) {
          button.classList.add(`basemap-${name}`);
          const preview = L.DomUtil.create('img', 'leaflet-basemap-preview', button);
          preview.alt = '';
          preview.draggable = false;
          preview.decoding = 'async';
          preview.addEventListener('error', () => { preview.hidden = true; });
          // Fixed style samples use the initial cemetery view; panning/GPS does
          // not trigger extra preview requests to either imagery provider.
          const sample = basemapPreview(name, map.getCenter());
          samples[name] = sample;
          if (sample) { preview.src = sample.url; preview.style.objectPosition = sample.position; }
          else preview.hidden = true;
          const caption = L.DomUtil.create('span', 'leaflet-basemap-caption', button);
          caption.textContent = label;
          const selected = L.DomUtil.create('span', 'leaflet-basemap-selected', button);
          selected.setAttribute('aria-hidden', 'true');
          selected.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.3"><path d="m3 8 3 3 7-7"/></svg>';
        } else button.textContent = label;
        button.setAttribute('aria-label', `Use ${label} background`);
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => { selectBasemap(name); setExpanded(false, true); });
        buttons[name] = button;
      });
      if (previewTiles) {
        const credits = L.DomUtil.create('div', 'leaflet-basemap-preview-credits', optionsContainer);
        credits.innerHTML = 'Previews: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>';
      }
      status = L.DomUtil.create('div', 'leaflet-basemap-status', container);
      status.setAttribute('role', 'status');
      status.hidden = true;
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.disableScrollPropagation(container);
      return container;
    },
  });
  const control = new BasemapControl().addTo(map);
  // The guest panel can host this control; Leaflet still owns its lifecycle
  // and removes it normally during map disposal.
  (mountTarget || map.getContainer()).appendChild(control.getContainer());
  selectBasemap(initialBasemap === 'satellite' ? 'satellite' : 'map');
  if (compact) {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    map.on('click', closeFromMap);
  }

  const remove = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(fallbackTimer);
    map.off('unload', remove);
    if (compact) {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
      map.off('click', closeFromMap);
    }
    control.remove();
    Object.values(layers).forEach(layer => {
      layer.off();
      if (map.hasLayer(layer)) map.removeLayer(layer);
    });
  };
  map.on('unload', remove);
  return { remove };
}
