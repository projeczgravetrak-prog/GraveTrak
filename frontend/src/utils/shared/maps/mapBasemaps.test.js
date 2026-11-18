import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { basemapPreview, MAP_TILE_URL, SATELLITE_TILE_URL } from './mapPreview.js';

// Unit doubles exercise the Leaflet control, with no browser or tile requests.
class Element {
  constructor(tag, className = '') {
    this.tag = tag; this.className = className; this.children = []; this.attributes = {}; this.events = {};
    this.style = {};
    this.classList = { add: name => { this.className += ` ${name}`; } };
  }
  appendChild(child) { child.remove(); this.children.push(child); child.parent = this; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, listener) { this.events[name] = listener; }
  contains(target) { return target === this || this.children.some(child => child.contains(target)); }
  focus() { this.focused = true; }
}
const find = (node, className) => node.children.flatMap(child => [
  ...(child.className.split(' ').includes(className) ? [child] : []), ...find(child, className),
]);

function fixture(options = {}) {
  const layers = [], changes = [], documentEvents = new Map();
  const document = { addEventListener: (name, callback) => documentEvents.set(name, callback), removeEventListener: name => documentEvents.delete(name) };
  const map = {
    root: new Element('div'), layers: new Set(), events: {},
    getContainer() { return this.root; }, getCenter: () => ({ lat: 13.93848, lng: 121.62078 }),
    removeLayer(layer) { this.layers.delete(layer); }, hasLayer(layer) { return this.layers.has(layer); },
    on(name, callback) { this.events[name] = callback; }, off(name) { delete this.events[name]; },
    fire(name, event) { this.events[name]?.(event); },
  };
  const L = {
    tileLayer(url, settings) {
      const layer = { url, settings, events: {}, on(name, callback) { this.events[name] = callback; return this; },
        off() { this.events = {}; }, addTo(target) { target.layers.add(this); return this; } };
      layers.push(layer); return layer;
    },
    DomUtil: { create(tag, className, parent) { const element = new Element(tag, className); parent?.appendChild(element); return element; } },
    DomEvent: { disableClickPropagation() {}, disableScrollPropagation() {} },
    Control: { extend(definition) { return class {
      addTo(target) { this.container = definition.onAdd.call(this); target.root.appendChild(this.container); return this; }
      getContainer() { return this.container; }
      remove() { this.container.remove(); }
    }; } },
  };
  const source = readFileSync(new URL('./mapBasemaps.js', import.meta.url), 'utf8')
    .replace("import L from 'leaflet';", '')
    .replace("import { basemapPreview, MAP_TILE_URL, SATELLITE_TILE_URL } from './mapPreview.js';", '')
    .replace('export function addBasemapControl', 'function addBasemapControl');
  const add = vm.runInNewContext(`${source}\naddBasemapControl;`, { L, basemapPreview, MAP_TILE_URL, SATELLITE_TILE_URL, setTimeout, clearTimeout, document });
  const target = options.previewTiles ? new Element('div') : map.root;
  const control = add(map, { mountTarget: target, onChange: name => changes.push(name), ...options });
  return { map, layers, changes, target, control, documentEvents, buttons: find(target, 'leaflet-basemap-button') };
}

test('compact map style starts as one thumbnail and selecting a style closes the choices without remounting the map', () => {
  const f = fixture({ previewTiles: true, collapsible: true });
  const toggle = find(f.target, 'leaflet-basemap-toggle')[0], picker = find(f.target, 'leaflet-basemap-popover')[0];
  assert.equal(picker.hidden, true);
  assert.equal(toggle.attributes['aria-expanded'], 'false');
  assert.equal(find(toggle, 'leaflet-basemap-caption')[0].textContent, 'Map');
  toggle.events.click(); assert.equal(picker.hidden, false); assert.equal(f.buttons[0].focused, true);
  f.buttons[1].events.click();
  assert.equal(picker.hidden, true); assert.equal(toggle.attributes['aria-expanded'], 'false');
  assert.equal(find(toggle, 'leaflet-basemap-caption')[0].textContent, 'Satellite');
  assert.match(find(toggle, 'leaflet-basemap-preview')[0].src, /World_Imagery/);
  assert.deepEqual(f.changes, ['map', 'satellite']); assert.equal(f.map.layers.size, 1);
  toggle.events.click(); f.buttons[1].events.click();
  assert.equal(picker.hidden, true); assert.equal(f.changes.length, 2);
  f.control.remove();
});

test('compact choices close on Escape, map taps, and outside focus, with listeners disposed on unload', () => {
  const f = fixture({ previewTiles: true, collapsible: true });
  const toggle = find(f.target, 'leaflet-basemap-toggle')[0], picker = find(f.target, 'leaflet-basemap-popover')[0];
  toggle.events.click();
  f.documentEvents.get('pointerdown')({ target: f.buttons[0] }); assert.equal(picker.hidden, false);
  let prevented = false;
  f.documentEvents.get('keydown')({ key: 'Escape', preventDefault: () => { prevented = true; } });
  assert.equal(picker.hidden, true); assert.equal(toggle.focused, true); assert.equal(prevented, true);
  toggle.events.click(); f.map.fire('click'); assert.equal(picker.hidden, true);
  toggle.events.click(); f.documentEvents.get('focusin')({ target: new Element('input') }); assert.equal(picker.hidden, true);
  toggle.events.click(); f.documentEvents.get('pointerdown')({ target: new Element('canvas') }); assert.equal(picker.hidden, true);
  f.map.fire('unload');
  assert.equal(f.documentEvents.size, 0); assert.equal(f.map.events.click, undefined);
  assert.equal(f.target.children.length, 0); assert.equal(f.map.layers.size, 0);
});

test('a failed satellite load updates the collapsed thumbnail and keeps the fallback message visible', async () => {
  const f = fixture({ previewTiles: true, collapsible: true, initialBasemap: 'satellite' });
  const toggle = find(f.target, 'leaflet-basemap-toggle')[0];
  f.layers[0].events.loading(); f.layers[0].events.tileerror(); f.layers[0].events.load();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(find(toggle, 'leaflet-basemap-caption')[0].textContent, 'Map');
  assert.equal(toggle.attributes['aria-expanded'], 'false');
  assert.equal(find(f.target, 'leaflet-basemap-status')[0].hidden, false);
  f.control.remove();
});

test('preview tiles mount in the guest panel and switching retains the active layer and accessible state', () => {
  const f = fixture({ previewTiles: true });
  assert.equal(f.map.root.children.length, 0);
  assert.equal(f.target.children.length, 1);
  assert.deepEqual(find(f.target, 'leaflet-basemap-caption').map(element => element.textContent), ['Map', 'Satellite']);
  const images = find(f.target, 'leaflet-basemap-preview');
  assert.match(images[0].src, /^https:\/\/tile\.openstreetmap\.org\/16\//);
  assert.match(images[1].src, /World_Imagery\/MapServer\/tile\/16\//);
  assert.equal(f.buttons[0].attributes['aria-pressed'], 'true');
  assert.equal(f.buttons[1].attributes['aria-label'], 'Use Satellite background');
  f.buttons[1].events.click();
  assert.deepEqual(f.changes, ['map', 'satellite']);
  assert.equal(f.buttons[1].attributes['aria-pressed'], 'true');
  assert.equal(f.buttons[0].attributes['aria-pressed'], 'false');
  assert.equal(f.map.layers.size, 1);
  assert.equal(f.map.hasLayer(f.layers[1]), true);
  images[1].events.error();
  assert.equal(images[1].hidden, true);
  assert.equal(f.buttons[1].attributes['aria-pressed'], 'true');
  f.control.remove(); f.control.remove();
  assert.equal(f.target.children.length, 0);
  assert.equal(f.map.layers.size, 0);
});

test('failed satellite imagery returns to Map and updates preview selection and status', async () => {
  const f = fixture({ previewTiles: true, initialBasemap: 'satellite' });
  const satellite = f.layers[0];
  satellite.events.loading(); satellite.events.tileerror(); satellite.events.load();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(f.changes, ['satellite', 'map']);
  assert.equal(f.buttons[0].attributes['aria-pressed'], 'true');
  const status = find(f.target, 'leaflet-basemap-status')[0];
  assert.equal(status.textContent, 'Satellite unavailable. Showing Map.');
  assert.equal(status.hidden, false);
  f.control.remove();
});

test('other map workspaces retain their existing text selector and unload cleanup', () => {
  const f = fixture();
  assert.deepEqual(f.buttons.map(button => button.textContent), ['Map', 'Satellite']);
  assert.equal(find(f.target, 'leaflet-basemap-preview').length, 0);
  f.buttons[1].events.click();
  assert.equal(f.buttons[1].attributes['aria-pressed'], 'true');
  f.map.fire('unload');
  assert.equal(f.target.children.length, 0);
  assert.equal(f.map.layers.size, 0);
});
