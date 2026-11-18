import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as routing from '../shared/maps/pedestrianRouting.js';
import { createRouteCamera } from './routeCamera.js';
import { createRouteUpdates } from './routeUpdates.js';
import { buildPublicLocationIndex, createPublicRecordResolver, publicRecordCemetery } from './publicRecordLocation.js';
import { siteData } from '../../data/cemeteryLayout.js';
import { combineWalkingRoutes, routeCalloutPoint } from './wayfinding.js';
import { createArrivalDetector } from './navigationArrival.js';

// Exercise the page's actual event handler with simulated Leaflet/GPS and a
// deterministic clock. No browser, private location, or network is involved.
const source = readFileSync(new URL('../../pages/PublicMapPage.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const handler = source.slice(source.indexOf('  const handleNavigateRoute = useCallback('), source.indexOf('\n\n  useEffect(', source.indexOf('  const handleNavigateRoute = useCallback(')));
const selectionHandlers = source.slice(source.indexOf('  const handleMapGraveSelect = useCallback('), source.indexOf('  const safeFlyTo = useCallback('));
const stopHandler = source.slice(source.indexOf('  const stopNavigation = useCallback('), source.indexOf('  const handleSearchResultSelect = useCallback('));
const oldPaths = JSON.parse(source.match(/const pathwaysGeoJson = ([\s\S]*?);/)[1]);
const newMap = JSON.parse(readFileSync(new URL('../../../anothermap.json', import.meta.url), 'utf8'));
const boundary = JSON.parse(readFileSync(new URL('../../data/oldCemeteryBoundary.json', import.meta.url), 'utf8'));
const entrance = [13.939330, 121.619764];
const target = [13.93899233350628, 121.6203097766633];
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function fixture(approach = async () => { throw new Error('Service unavailable'); }) {
  let time = 100000, id = 0, success, failure, watchSuccess, watchError;
  const timers = new Map(), layers = new Set(), events = new Map(), state = {}, cleared = [], requests = [], selections = [], recent = [];
  const schedule = (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id; };
  const cancel = id => timers.delete(id);
  const map = {
    stop() {}, getCenter: () => ({ lat: 14, lng: 121 }), getZoom: () => 18, getMaxZoom: () => 22,
    getContainer: () => ({ addEventListener() {}, removeEventListener() {} }), on() {}, off() {},
    fitBounds() {}, flyTo() {}, invalidateSize() {}, project: p => ({ subtract: () => p }), unproject: p => p,
    removeLayer: layer => layers.delete(layer),
  };
  const layer = (coords, options = {}) => ({ coords, options, radius: options.radius, light: { style: {} }, events: {}, on(name, callback) { this.events[name] = callback; return this; }, addTo() { layers.add(this); return this; },
    setLatLng(p) { this.coords = p; return this; }, setRadius(radius) { this.radius = radius; return this; }, getElement() { return { querySelector: () => this.light }; }, setStyle() {} });
  const ctx = {
    ...routing, combineWalkingRoutes, routeCalloutPoint, AbortController, Date: { now: () => time }, useCallback: fn => fn,
    resolvePublicTarget: createPublicRecordResolver([], () => null), publicRecordCemetery,
    mapRef: { current: map }, isMountedRef: { current: true }, savedCemeteryPathways: [], savedCemeterySections: [],
    CEMETERY_CENTER: entrance, ANOTHER_CEMETERY_CENTER: [13.931237, 121.620764],
    OLD_CEMETERY_ENTRANCE: entrance, NEW_CEMETERY_ENTRANCE: [13.932708, 121.621159],
    oldCemeteryBoundary: boundary, pathwaysGeoJson: oldPaths, anotherMapData: newMap,
    onSelectGrave: grave => { selections.push(grave); state.SelectedGrave = grave; },
    addToRecentSearches: grave => recent.push(grave), showToast: message => state.toast = message, showDestinationMarker() {},
    setTimeout: schedule, clearTimeout: cancel, requestAnimationFrame: fn => schedule(fn, 16), cancelAnimationFrame: cancel,
    L: { marker: layer, circle: layer, polyline: layer, divIcon: value => value, layerGroup: layer },
    document: { querySelector: () => null },
    window: { innerWidth: 1200, matchMedia: () => ({ matches: true }),
      addEventListener: (name, fn) => events.set(name, fn), removeEventListener: name => events.delete(name) },
    navigator: { geolocation: { watchPosition: (ok, error) => { watchSuccess = ok; watchError = error; return 7; }, clearWatch: id => cleared.push(id) } },
    requestRoutePosition: (ok, error) => { success = ok; failure = error; },
    routeLocationErrorMessage: error => error.message,
    assessRoutePosition: position => routing.assessRoutePosition(position, time),
    createRouteCamera: (map, options) => createRouteCamera(map, { ...options, schedule, cancel }),
    createRouteUpdates: (calculate, options) => createRouteUpdates(calculate, { ...options, schedule, cancel, now: () => time }),
    createArrivalDetector: destination => createArrivalDetector(destination, { now: () => time }),
    fetchWalkingApproach: (...args) => { requests.push(args); return approach(...args); },
  };
  for (const name of ['navigationStartViewRef', 'routeAbortControllerRef', 'routeAnimationFrameRef', 'routeLayerRef', 'userMarkerRef', 'destinationMarkerRef', 'routeCameraRef', 'navigationRouteChoiceRef', 'navigationArrivalRef', 'navigationWatchId', 'orientationHandlerRef']) ctx[name] = { current: null };
  ctx.navigationActiveRef = { current: false };
  for (const name of ['RouteCameraState', 'IsNavigating', 'RouteOrigin', 'RouteNotice', 'PubOpen', 'LandingOpen', 'PubSearchOpen', 'LandingSearchOpen', 'RouteDestination', 'ArrivalPrompt', 'NavStats']) ctx[`set${name}`] = value => { state[name] = typeof value === 'function' ? value(state[name]) : value; };
  vm.createContext(ctx);
  vm.runInContext(`${selectionHandlers}\n${stopHandler}\n${handler}\nglobalThis.navigate = handleNavigateRoute; globalThis.selectPlot = handleMapGraveSelect; globalThis.selectMarker = handleMarkerClick; globalThis.clickMap = handleMapClick; globalThis.stop = stopNavigation;`, ctx);
  const position = (coords = target, accuracy = 5, timestamp = time) => ({ timestamp, coords: { latitude: coords[0], longitude: coords[1], accuracy, heading: 0 } });
  return { ctx, state, layers, events, timers, cleared, requests, selections, recent, position,
    navigate: (grave = { id: 'test', latlng: target, cemeteryMap: 'old' }) => ctx.navigate(grave),
    initial: (...args) => success(position(...args)), fail: error => failure(error),
    watch: (...args) => watchSuccess(position(...args)), watchError: error => watchError(error),
    exit: () => ctx.routeAbortControllerRef.current?.abort(),
    advance: async ms => { time += ms; for (const [id, timer] of [...timers]) if (timer.at <= time) { timers.delete(id); timer.fn(); } await flush(); },
  };
}

test('plot, marker, and background clicks still select and dismiss records outside navigation', () => {
  const f = fixture(), plot = { id: 'plot' }, marker = { id: 'marker' };
  assert.equal(f.ctx.selectPlot(plot), true);
  assert.equal(f.state.SelectedGrave, plot);
  f.ctx.selectMarker(marker);
  assert.equal(f.state.SelectedGrave, marker);
  assert.deepEqual(f.recent, [marker]);
  f.ctx.clickMap();
  assert.equal(f.state.SelectedGrave, null);
});

test('accidental plot and background taps preserve the destination while GPS is loading and following', async () => {
  const f = fixture(), destination = { id: 'destination', latlng: target, cemeteryMap: 'old' };
  f.ctx.selectPlot(destination); f.navigate(destination);
  const controller = f.ctx.routeAbortControllerRef.current, routeDestination = f.state.RouteDestination;
  const other = { id: 'misclicked-plot', latlng: entrance, cemeteryMap: 'old' };
  const tapOtherPlots = () => {
    assert.equal(f.ctx.selectPlot(other), false);
    f.ctx.selectMarker(other); f.ctx.clickMap();
    assert.equal(f.state.SelectedGrave, destination);
    assert.equal(f.state.RouteDestination, routeDestination);
    assert.equal(f.state.IsNavigating, true);
    assert.equal(f.ctx.routeAbortControllerRef.current, controller);
    assert.equal(controller.signal.aborted, false);
    assert.equal(f.selections.length, 1);
    assert.equal(f.recent.length, 1, 'Ignored taps do not enter recent searches');
    assert.deepEqual(f.cleared, []);
  };
  tapOtherPlots();
  f.initial(); await flush();
  const route = f.ctx.routeLayerRef.current, marker = f.ctx.userMarkerRef.current;
  assert.equal(f.ctx.routeCameraRef.current.start(), true);
  tapOtherPlots();
  assert.equal(f.ctx.routeLayerRef.current, route);
  assert.equal(f.ctx.userMarkerRef.current, marker);
  assert.equal(f.state.RouteCameraState.mode, 'following');
  await f.advance(5000); f.watch([target[0] + .00006, target[1]]); await flush();
  assert.ok(f.ctx.routeLayerRef.current);
  assert.equal(f.state.NavStats.mode, 'Walking');
  f.exit();
});

test('Exit ends navigation and the same retained plot handler can select a new destination', async () => {
  const f = fixture(), selectPlot = f.ctx.selectPlot;
  f.navigate(); f.initial(); await flush();
  f.ctx.stop({ clearSelection: true });
  assert.equal(f.ctx.navigationActiveRef.current, false);
  assert.equal(f.state.IsNavigating, false);
  assert.equal(f.state.RouteDestination, null);
  assert.equal(f.ctx.routeLayerRef.current, null);
  assert.deepEqual(f.cleared, [7]);
  assert.equal(f.layers.size, 0);
  const next = { id: 'next-plot', latlng: entrance, cemeteryMap: 'old' };
  assert.equal(selectPlot(next), true);
  assert.equal(f.state.SelectedGrave, next);
  f.navigate(next);
  assert.equal(f.ctx.navigationActiveRef.current, true);
  assert.equal(f.state.RouteDestination.id, next.id);
  f.exit();
});

test('explicit new directions replace the old session while accidental taps remain blocked', async () => {
  const f = fixture();
  f.navigate(); f.initial(); await flush();
  const previous = f.ctx.routeAbortControllerRef.current;
  f.navigate({ id: 'new-destination', latlng: entrance, cemeteryMap: 'old' });
  assert.equal(previous.signal.aborted, true);
  assert.equal(f.ctx.navigationActiveRef.current, true);
  assert.equal(f.state.RouteDestination.id, 'new-destination');
  assert.equal(f.ctx.selectPlot({ id: 'another-misclick' }), false);
  f.initial(); await flush();
  assert.equal(f.state.NavStats.mode, 'Walking');
  assert.equal(f.state.RouteDestination.id, 'new-destination');
  f.exit();
});

test('both bundled walkway graphs connect every node to their cemetery entrance', () => {
  for (const [code, features, start] of [['old', oldPaths.features, entrance], ['new', newMap.features, [13.932708, 121.621159]]]) {
    const graph = routing.buildWalkingGraph(routing.activePublicPaths(features, [], code));
    assert.ok(graph.nodes.length > 20);
    for (const node of graph.nodes) assert.ok(Number.isFinite(routing.walkingPath(graph, start, node.coords).distance));
  }
});

test('initial fix draws marker immediately and internal GPS avoids an entrance detour', async () => {
  const f = fixture(); f.navigate(); f.initial();
  assert.ok(f.ctx.userMarkerRef.current);
  assert.match(f.ctx.userMarkerRef.current.light.style.transform, /rotate\(0deg\)/);
  await flush();
  assert.equal(f.state.NavStats.mode, 'Walking');
  assert.equal(f.requests.length, 0);
  assert.equal(f.state.RouteCameraState.hasLocation, true);
  const route=f.ctx.routeLayerRef.current.coords.find(layer=>layer.options.className==='wayfinding-main');
  assert.equal(route.options.color,'#1d4ed8');
  assert.equal(route.options.dashArray,undefined);
  assert.equal(f.ctx.routeAnimationFrameRef.current,null);
  f.exit(); assert.equal(f.layers.size, 0); assert.equal(f.timers.size, 0);
  assert.equal(f.events.size, 0); assert.deepEqual(f.cleared, [7]);
  f.watch(); await flush(); assert.equal(f.layers.size, 0);
});

test('arrival opens a confirmation while route, GPS watch and navigation remain active until the user confirms', async () => {
  const f = fixture(); f.navigate(); f.initial(); await flush();
  assert.equal(f.state.ArrivalPrompt, null);
  await f.advance(4000); f.watch(); await flush();
  const prompt = f.state.ArrivalPrompt, actions = f.ctx.navigationArrivalRef.current;
  assert.equal(prompt.source, 'gps'); assert.equal(prompt.destination.id, 'test');
  assert.equal(f.state.IsNavigating, true); assert.equal(f.ctx.navigationActiveRef.current, true);
  assert.ok(f.ctx.routeLayerRef.current); assert.equal(f.ctx.navigationWatchId.current, 7); assert.equal(f.cleared.length, 0);
  assert.equal(actions.confirm(prompt.session), true);
  assert.equal(f.state.IsNavigating, false); assert.equal(f.state.ArrivalPrompt, null); assert.equal(f.state.NavStats, null);
  assert.equal(f.ctx.navigationArrivalRef.current, null); assert.equal(f.ctx.navigationWatchId.current, null);
  assert.equal(f.layers.size, 0); assert.equal(f.timers.size, 0); assert.equal(f.events.size, 0); assert.deepEqual(f.cleared, [7]);
  assert.equal(f.state.SelectedGrave.id, 'test'); assert.match(f.state.toast, /Tapos na ang navigation/);
  assert.equal(actions.confirm(prompt.session), false);
});

test('Not yet dismisses only the arrival prompt and the user can reopen it to finish later', async () => {
  const f = fixture(); f.navigate(); f.initial(); await flush(); await f.advance(4000); f.watch(); await flush();
  const prompt = f.state.ArrivalPrompt, actions = f.ctx.navigationArrivalRef.current;
  actions.continue(prompt.session); assert.equal(f.state.ArrivalPrompt, null); assert.equal(f.state.IsNavigating, true);
  assert.equal(actions.confirm(prompt.session), false); assert.equal(f.ctx.navigationWatchId.current, 7);
  await f.advance(5000); f.watch(); await flush(); assert.equal(f.state.ArrivalPrompt, null);
  actions.open(); assert.equal(f.state.ArrivalPrompt.source, 'manual');
  assert.equal(actions.confirm(f.state.ArrivalPrompt.session), true); assert.equal(f.state.IsNavigating, false);
});

test('manual visual confirmation works without a precise GPS signal and still requires the confirmation action', async () => {
  const f = fixture(); f.navigate(); f.initial(target, 209); await flush();
  assert.equal(f.state.ArrivalPrompt, null);
  const actions = f.ctx.navigationArrivalRef.current;
  actions.open(); assert.equal(f.state.ArrivalPrompt.source, 'manual'); assert.equal(f.state.IsNavigating, true);
  actions.continue(f.state.ArrivalPrompt.session); assert.equal(f.state.IsNavigating, true);
  actions.open(); actions.confirm(f.state.ArrivalPrompt.session); assert.equal(f.state.IsNavigating, false);
});

test('imprecise fixes at the pin and a zero-distance walkway endpoint away from the pin do not notify arrival', async () => {
  const coarse = fixture(); coarse.navigate(); coarse.initial(target, 25); await flush(); await coarse.advance(5000); coarse.watch(target, 25); await flush();
  assert.equal(coarse.state.ArrivalPrompt, null); coarse.exit();
  const f = fixture(), origin = [14, 121.0007], pin = [14.00018, 121.0007];
  f.ctx.pathwaysGeoJson = { features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[121, 14], [121.001, 14]] } }] };
  f.navigate({ id: 'away-from-path', cemeteryMap: 'old', latlng: pin }); f.initial(origin); await flush(); await f.advance(5000); f.watch(origin); await flush();
  assert.equal(f.state.NavStats.eta, 'At path endpoint'); assert.equal(f.state.NavStats.distance, '0 m'); assert.equal(f.state.ArrivalPrompt, null); f.exit();
});

test('exit clears the prompt and stale session confirmations cannot end new directions', async () => {
  const f = fixture(); f.navigate(); f.initial(); await flush(); await f.advance(4000); f.watch(); await flush();
  const oldPrompt = f.state.ArrivalPrompt, oldActions = f.ctx.navigationArrivalRef.current;
  f.navigate({ id: 'replacement', latlng: target, cemeteryMap: 'old' });
  assert.equal(f.state.ArrivalPrompt, null); assert.equal(oldActions.confirm(oldPrompt.session), false);
  const actions = f.ctx.navigationArrivalRef.current; actions.open(); assert.equal(actions.confirm(oldPrompt.session), false);
  assert.equal(f.state.IsNavigating, true); assert.equal(f.state.ArrivalPrompt.destination.id, 'replacement');
  f.exit(); assert.equal(f.state.ArrivalPrompt, null); assert.equal(f.ctx.navigationArrivalRef.current, null);
  f.initial(); await flush(); assert.equal(f.state.ArrivalPrompt, null);
});

test('solid blue main and dashed optional routes can be selected and survive GPS recalculation', async()=>{
 const f=fixture();
 const line=coordinates=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates}});
 f.ctx.pathwaysGeoJson={features:[
   line([[121,14],[121.001,14]]),line([[121.001,14],[121.001,14.001]]),
   line([[121.001,14.001],[121,14.001]]),line([[121,14.001],[121,14]]),
 ]};
 const pin=[14.001,121.0007], origin=[14,121.0002];
 f.navigate({id:'loop-target',cemeteryMap:'old',latlng:pin});f.initial(origin);await flush();
 assert.equal(f.state.NavStats.choices.length,2);
 assert.equal(f.state.NavStats.selectedRoute,'main');
 const initial=f.ctx.routeLayerRef.current.coords;
 const primary=initial.find(layer=>layer.options.className==='wayfinding-main');
 const optional=initial.find(layer=>layer.options.className==='wayfinding-optional');
 assert.equal(primary.options.color,'#1d4ed8');assert.equal(primary.options.dashArray,undefined);
 assert.equal(optional.options.color,'#3b82f6');assert.equal(optional.options.dashArray,'12, 12');
 assert.ok(initial.indexOf(optional)<initial.indexOf(primary),'The solid selected route stays above shared dashed segments');
 f.ctx.navigationRouteChoiceRef.current('alternative');
 assert.equal(f.state.NavStats.selectedRoute,'alternative');
 const selected=f.ctx.routeLayerRef.current.coords.find(layer=>layer.options.className==='wayfinding-main');
 assert.deepEqual(Array.from(selected.coords[0],point=>Array.from(point)),Array.from(optional.coords[0],point=>Array.from(point)));
 assert.equal(f.state.NavStats.distance,f.state.NavStats.choices.find(choice=>choice.key==='alternative').distance);
 assert.equal(f.ctx.routeCameraRef.current.start(),true);
 await f.advance(5000);f.watch([14,121.0003]);await flush();
 assert.equal(f.state.NavStats.selectedRoute,'alternative');
 assert.equal(f.state.NavStats.choices.length,2);
 // The optional physical path becomes the shortest after walking toward it.
 // Navigation must continue along it instead of blindly following the old label.
 await f.advance(5000);f.watch([14,121.0007]);await flush();
 assert.equal(f.state.NavStats.selectedRoute,'main');
 assert.ok(f.ctx.routeLayerRef.current.coords.find(layer=>layer.options.className==='wayfinding-main').coords[0].some(point=>Math.abs(point[1]-121.001)<1e-9));
 f.exit();assert.equal(f.ctx.navigationRouteChoiceRef.current,null);assert.equal(f.layers.size,0);assert.equal(f.timers.size,0);
});

test('one mapped walkway displays only the main option and loses choices when GPS goes stale',async()=>{
 const f=fixture();
 f.ctx.pathwaysGeoJson={features:[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[121,14],[121.001,14]]}}]};
 f.navigate({id:'single-target',cemeteryMap:'old',latlng:[14,121.0008]});f.initial([14,121.0002]);await flush();
 assert.equal(f.state.NavStats.choices.length,1);
 assert.equal(f.ctx.routeLayerRef.current.coords.some(layer=>layer.options.className==='wayfinding-optional'),false);
 f.ctx.navigationRouteChoiceRef.current('alternative');assert.equal(f.state.NavStats.selectedRoute,'main');
 await f.advance(60001);
 assert.equal(f.ctx.routeLayerRef.current,null);assert.equal(f.state.NavStats.choices,undefined);
 f.ctx.navigationRouteChoiceRef.current('main');assert.equal(f.ctx.routeLayerRef.current,null);
 f.exit();
});

test('weak or stale GPS pauses following and a fresh fix restores a usable route', async () => {
  const f = fixture(); f.navigate(); f.initial(); await flush();
  assert.equal(f.ctx.routeCameraRef.current.start(), true);
  await f.advance(1000); f.watch(target, 100); await flush();
  assert.equal(f.state.NavStats.mode, 'Approximate location');
  assert.ok(f.ctx.userMarkerRef.current);
  assert.equal(f.ctx.routeCameraRef.current.start(), false);
  await f.advance(5000); f.watch(); await flush();
  await f.advance(5000); // Allow the coalesced precision-change route update.
  assert.equal(f.state.NavStats.mode, 'Walking');
  assert.equal(f.ctx.routeCameraRef.current.start(), true);
  await f.advance(60001);
  assert.equal(f.state.NavStats.mode, 'Waiting for location');
  assert.equal(f.ctx.routeLayerRef.current, null);
  assert.equal(f.ctx.userMarkerRef.current, null); f.exit();
});

test('209-metre accuracy uses the reported outside location, not an entrance-only route', async () => {
  const origin = [13.9405, 121.619];
  const f = fixture(async start => ({ points: [start, entrance], distance: 160 }));
  f.navigate(); f.initial(origin, 209); await flush();
  assert.deepEqual(f.requests[0][0], origin);
  assert.equal(f.state.NavStats.mode, 'Approximate location');
  assert.equal(f.state.NavStats.external, true);
  assert.match(f.state.RouteOrigin, /Estimated location.*209/);
  assert.match(f.state.RouteNotice, /estimated location/);
  assert.deepEqual(f.ctx.userMarkerRef.current.coords, origin);
  assert.ok([...f.layers].some(layer => layer.radius === 209));
  assert.deepEqual(f.ctx.routeLayerRef.current.coords.find(layer => layer.options.className === 'wayfinding-main').coords[0][0], origin);
  assert.equal(f.ctx.routeCameraRef.current.start(), false);
  f.watchError({ code: 3, message: 'A new location fix timed out' });
  assert.equal(f.state.NavStats.mode, 'Approximate location');
  assert.ok(f.ctx.userMarkerRef.current);
  await f.advance(5000); f.watch(origin, 10); await flush();
  assert.equal(f.state.NavStats.mode, 'Walking');
  assert.equal(f.ctx.routeCameraRef.current.start(), true);
  f.exit(); assert.equal(f.layers.size, 0);
});

test('waiting for GPS draws no entrance route; a coarse fix starts from its own location', async () => {
  const f = fixture(); f.navigate(); f.fail({ code: 3, message: 'GPS timed out' }); await flush();
  assert.equal(f.state.NavStats.mode, 'Waiting for location');
  assert.equal(f.ctx.routeLayerRef.current, null);
  await f.advance(5000); f.watch(target, 209); await flush();
  assert.equal(f.state.NavStats.mode, 'Approximate location');
  assert.equal(f.requests.length, 0);
  assert.match(f.state.RouteOrigin, /Estimated location/);
  await f.advance(20000); f.watch(target, 209); await flush();
  assert.equal(f.state.NavStats.mode, 'Approximate location');
  assert.ok(f.ctx.userMarkerRef.current);
  f.exit();
});

test('permission failure and failed external service never substitute an entrance route', async () => {
  const denied = fixture(); denied.navigate(); denied.fail({ code: 1, message: 'Location denied' }); await flush();
  assert.equal(denied.state.NavStats.mode, 'Waiting for location');
  assert.equal(denied.ctx.routeLayerRef.current, null);
  assert.equal(denied.ctx.navigationWatchId.current, null); denied.exit();
  const outside = fixture(); outside.navigate(); outside.initial([14, 121]); await flush();
  assert.equal(outside.requests.length, 1);
  assert.equal(outside.state.NavStats.mode, 'No route');
  assert.equal(outside.state.RouteCameraState.hasLocation, false);
  assert.equal(outside.ctx.routeLayerRef.current, null); outside.exit();
});

test('a stationary GPS fix retries a failed outside route after the service cooldown', async () => {
  let calls=0;
  const origin=[13.9405,121.619];
  const f=fixture(async start=>{
    if(++calls===1)throw new Error('Service unavailable');
    return {points:[start,entrance],distance:160};
  });
  f.navigate();f.initial(origin);await flush();
  assert.equal(f.ctx.routeLayerRef.current,null);
  await f.advance(15000);f.watch(origin);await flush();
  assert.equal(calls,2);assert.equal(f.state.NavStats.mode,'Walking');
  assert.deepEqual(f.ctx.routeLayerRef.current.coords.find(layer => layer.options.className === 'wayfinding-main').coords[0][0],origin);
  f.exit();
});

test('moving more than the cache radius during the road cooldown keeps the route until the deferred refresh',async()=>{
 const origin=[13.9405,121.619], moved=[13.9408,121.619];
 const f=fixture(async start=>({points:[start,entrance],distance:180}));
 f.navigate();f.initial(origin);await flush();
 const loaded=f.ctx.routeLayerRef.current;
 await f.advance(5000);f.watch(moved);await flush();
 assert.equal(f.requests.length,1);
 assert.equal(f.ctx.routeLayerRef.current,loaded);
 assert.equal(f.state.NavStats.error,false);
 assert.equal(f.state.NavStats.updating,true);
 assert.equal(f.ctx.routeCameraRef.current.start(),false);
 await f.advance(10000);
 assert.equal(f.requests.length,2);
 assert.deepEqual(f.requests[1][0],moved);
 assert.equal(f.state.NavStats.mode,'Walking');assert.equal(f.state.NavStats.updating,false);
 f.exit();assert.equal(f.layers.size,0);assert.equal(f.timers.size,0);
});

test('a failed road refresh retains the previous route as a preview and retries without another GPS movement',async()=>{
 let calls=0;
 const origin=[13.9405,121.619], moved=[13.9408,121.619];
 const f=fixture(async start=>{if(++calls===2)throw new Error('Temporary network failure');return {points:[start,entrance],distance:180};});
 f.navigate();f.initial(origin);await flush();
 const loaded=f.ctx.routeLayerRef.current;
 await f.advance(16000);f.watch(moved);await flush();
 assert.equal(f.requests.length,2);
 assert.equal(f.ctx.routeLayerRef.current,loaded);
 assert.equal(f.state.NavStats.error,false);assert.equal(f.state.NavStats.updating,true);
 assert.equal(f.ctx.routeCameraRef.current.start(),false);
 assert.match(f.state.RouteNotice,/previous route/i);
 await f.advance(15000);
 assert.equal(f.requests.length,3);assert.equal(f.state.NavStats.mode,'Walking');
 assert.equal(f.state.NavStats.updating,false);assert.equal(f.state.RouteCameraState.hasLocation,true);
 f.exit();assert.equal(f.layers.size,0);assert.equal(f.timers.size,0);
});

test('Exit cancels a deferred refresh and its late response cannot restore the old route',async()=>{
 let finish,calls=0;
 const f=fixture(async start=>{if(++calls===2)return new Promise(resolve=>{finish=resolve;});return {points:[start,entrance],distance:180};});
 f.navigate();f.initial([13.9405,121.619]);await flush();
 await f.advance(5000);f.watch([13.9408,121.619]);await flush();
 assert.ok(f.ctx.routeLayerRef.current);
 await f.advance(10000);assert.equal(calls,2);
 f.exit();assert.equal(f.timers.size,0);
 finish({points:[[13.9408,121.619],entrance],distance:180});await flush();
 assert.equal(f.ctx.routeLayerRef.current,null);assert.equal(f.layers.size,0);
});

test('one invalid GPS reading does not erase a route while the previous location remains fresh',async()=>{
 const f=fixture();f.navigate();f.initial();await flush();
 const loaded=f.ctx.routeLayerRef.current;
 await f.advance(1000);f.watch([NaN,121],5);await flush();
 assert.equal(f.ctx.routeLayerRef.current,loaded);assert.equal(f.state.NavStats.mode,'Walking');
 await f.advance(59001);
 assert.equal(f.ctx.routeLayerRef.current,null);assert.equal(f.state.NavStats.mode,'Waiting for location');
 f.exit();
});

test('a failed redraw preserves the last drawn route until a complete replacement succeeds',async()=>{
 const f=fixture();f.navigate();f.initial();await flush();
 const loaded=f.ctx.routeLayerRef.current, originalPolyline=f.ctx.L.polyline;
 f.ctx.L.polyline=()=>{throw new Error('Temporary redraw failure');};
 await f.advance(5000);f.watch([target[0]+.00006,target[1]]);await flush();
 assert.equal(f.ctx.routeLayerRef.current,loaded);
 assert.equal(f.layers.has(loaded),true);assert.equal(f.state.NavStats.updating,true);
 f.ctx.L.polyline=originalPolyline;
 await f.advance(5000);
 assert.notEqual(f.ctx.routeLayerRef.current,loaded);
 assert.equal(f.layers.has(loaded),false);assert.equal(f.state.NavStats.updating,false);
 f.exit();assert.equal(f.layers.size,0);
});

test('GPS permission loss cancels the retained preview and a pending automatic refresh',async()=>{
 const f=fixture(async start=>({points:[start,entrance],distance:180}));
 f.navigate();f.initial([13.9405,121.619]);await flush();
 await f.advance(5000);f.watch([13.9408,121.619]);await flush();
 assert.equal(f.state.NavStats.updating,true);
 f.watchError({code:1,message:'Location permission denied'});
 assert.equal(f.ctx.routeLayerRef.current,null);assert.equal(f.state.NavStats.mode,'Waiting for location');
 await f.advance(15000);assert.equal(f.requests.length,1);
 f.exit();assert.equal(f.timers.size,0);
});

test('a snapped road origin gets a separate connector from the exact reported location', async () => {
  const origin=[13.9405,121.619], snapped=[13.94055,121.619];
  const f=fixture(async()=>({points:[snapped,entrance],distance:160}));
  f.navigate();f.initial(origin,212);await flush();
  const drawn=f.ctx.routeLayerRef.current.coords;
  const connector=drawn.find(layer=>layer.options.className==='wayfinding-start-approach' && routing.distanceMeters(layer.coords[0],origin)<.01);
  assert.ok(connector);
  assert.deepEqual(Array.from(connector.coords[0]),origin);
  assert.deepEqual(Array.from(connector.coords[1]),snapped);
  assert.match(f.state.RouteNotice,/Start approach/);
  assert.equal(f.state.NavStats.mode,'Approximate location');
  f.exit();
});

test('retry cancels the old session and ignores its delayed external response', async () => {
  let finish;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  f.navigate(); f.initial([14, 121]); await flush();
  f.navigate(); f.initial(); await flush();
  assert.equal(f.state.NavStats.mode, 'Walking');
  const currentLayer = f.ctx.routeLayerRef.current;
  finish({ points: [[14, 121], entrance], distance: 10000 }); await flush();
  assert.equal(f.ctx.routeLayerRef.current, currentLayer);
  assert.equal(f.state.NavStats.external, false); f.exit();
});

test('missing target coordinates are rejected before starting GPS', () => {
  const f = fixture(); f.navigate({ latlng: [null, null] });
  assert.match(f.state.toast, /no valid map location/);
  assert.equal(f.ctx.routeAbortControllerRef.current, null);
});

test('a thin blue solid approach reaches the grave pin without extending the verified walkway', async () => {
  const pin = [target[0] + .00004, target[1]];
  const f = fixture(); f.navigate({id:'off-path-grave',latlng:pin,cemeteryMap:'old'});
  f.initial(); await flush();
  const drawn = f.ctx.routeLayerRef.current.coords;
  const walkway = drawn.find(layer=>layer.options.className==='wayfinding-main').coords.at(-1);
  const connector = drawn.find(layer=>layer.options.className==='wayfinding-grave-approach');
  assert.deepEqual(Array.from(connector.coords[0]),Array.from(walkway.at(-1)));
  assert.deepEqual(Array.from(connector.coords[1]),pin);
  assert.ok(routing.distanceMeters(walkway.at(-1),pin) > .2);
  assert.equal(connector.options.dashArray,undefined);
  assert.equal(connector.options.color,'#1d4ed8');
  assert.match(f.state.RouteNotice,/not a verified path/);
  f.exit(); assert.equal(f.layers.size,0);
});

test('Old Cemetery first-column directions avoid the longer turn onto the side pathway', async () => {
  const locationFor = buildPublicLocationIndex({ oldFeatures: siteData.features });
  const grave = { id: 'Section A-C1', section: 'Section A', col: 1, cemeteryMap: 'old' };
  const pin = locationFor(grave, 'old');
  const graph = routing.buildWalkingGraph(routing.activePublicPaths(oldPaths.features, [], 'old'));
  const nearest = routing.nearestWalkway(graph, pin);
  const formerRoute = routing.walkingPath(graph, entrance, nearest.coords);
  const f = fixture();
  f.navigate({ ...grave, latlng: pin }); f.initial(entrance); await flush();
  assert.equal(f.state.NavStats.mode, 'Walking');
  const layers = f.ctx.routeLayerRef.current.coords;
  const walkway = layers.find(layer => layer.options.className === 'wayfinding-main').coords[0];
  const endpoint = walkway.at(-1);
  const connector = layers.find(layer => layer.options.className === 'wayfinding-grave-approach' && routing.distanceMeters(layer.coords.at(-1), pin) < .01);
  assert.ok(connector);
  assert.ok(routing.distanceMeters(endpoint, nearest.coords) > 3);
  const distance = walkway.slice(1).reduce((sum, point, index) => sum + routing.distanceMeters(walkway[index], point), 0);
  const gap = routing.distanceMeters(endpoint, pin);
  assert.ok(distance + gap < formerRoute.distance + nearest.distance - 3);
  assert.ok(gap <= nearest.distance + 2);
  assert.equal(f.requests.length, 0);
  f.exit(); assert.equal(f.layers.size, 0);
});

test('a distant grave still returns a route error instead of drawing a long connector', async () => {
  const f=fixture(); f.navigate({id:'far-grave',latlng:[14,121],cemeteryMap:'old'});
  f.initial(); await flush();
  assert.equal(f.state.NavStats.error,true);
  assert.equal(f.ctx.routeLayerRef.current,null);
  f.exit();
});

test('New Cemetery search, recent, and saved records use the current niche location and New walkway', async () => {
  const newPoint = [13.9316016008, 121.6203179879];
  const record = { id: 'Section A-new-F2-C1', cemetery_map: 'new', section: 'Section A', floor: 2, col: 1 };
  for (const input of [record, { id: record.id, latlng: target }, { grave_id: record.id, cemeteryMap: 'new', latlng: target }]) {
    const f = fixture();
    f.ctx.resolvePublicTarget = createPublicRecordResolver([record], () => newPoint);
    f.navigate(input);
    assert.equal(f.state.RouteDestination.cemeteryMap, 'new');
    assert.deepEqual(f.state.RouteDestination.latlng, newPoint);
    f.initial(newPoint); await flush();
    assert.equal(f.state.NavStats.mode, 'Walking');
    assert.equal(f.requests.length, 0);
    f.exit();
  }
});

test('outside directions for a New Cemetery record use its own entrance even with stale cached coordinates', async () => {
  const newEntrance = [13.932708, 121.621159];
  const newPoint = [13.9316016008, 121.6203179879];
  const f = fixture(async start => ({ points: [start, newEntrance], distance: 1000 }));
  f.ctx.resolvePublicTarget = createPublicRecordResolver([{ id: 'new-niche', cemetery_code: 'new', floor: 2 }], () => newPoint);
  f.navigate({ id: 'new-niche', latlng: target }); f.initial([14, 121]); await flush();
  assert.deepEqual(Array.from(f.requests[0][1]), newEntrance);
  assert.equal(f.state.NavStats.mode, 'Walking');
  assert.equal(f.state.RouteDestination.cemeteryMap, 'new');
  f.exit();
});

test('outside navigation draws and labels a full dashed road alternative, then swaps it to solid on selection',async()=>{
 const origin=[13.9405,121.619];
 const mainRoad=[origin,[13.9401,121.6193],entrance];
 const otherRoad=[origin,[13.9405,121.6205],[13.9394,121.6205],entrance];
 const f=fixture(async()=>({points:mainRoad,distance:160,alternative:{points:otherRoad,distance:300}}));
 f.navigate();f.initial(origin);await flush();
 assert.equal(f.state.NavStats.choices.length,2);assert.equal(f.state.NavStats.alternativeScope,'road');
 const drawn=f.ctx.routeLayerRef.current.coords;
 assert.deepEqual(drawn.find(layer=>layer.options.className==='wayfinding-main').coords[0],mainRoad);
 const optional=drawn.find(layer=>layer.options.className==='wayfinding-optional');
 assert.deepEqual(optional.coords[0],otherRoad);assert.equal(optional.options.dashArray,'12, 12');
 assert.equal(optional.options.lineCap,'butt');
 const callouts=drawn.filter(layer=>layer.options.className==='wayfinding-route-label');
 assert.equal(callouts.length,2);
 assert.ok(callouts.every(label=>/min/.test(label.options.icon.html)&&/m/.test(label.options.icon.html)));
 const optionalLabel=callouts.find(label=>label.options.icon.className.includes('is-optional'));
 optionalLabel.events.click();
 assert.equal(f.state.NavStats.selectedRoute,'alternative');
 assert.equal(f.state.NavStats.distance,f.state.NavStats.choices.find(choice=>choice.key==='alternative').distance);
 const selected=f.ctx.routeLayerRef.current.coords.find(layer=>layer.options.className==='wayfinding-main');
 assert.deepEqual(selected.coords[0],otherRoad);assert.equal(selected.options.dashArray,undefined);
 assert.equal(f.requests.length,1);
 const remaining=f.ctx.routeLayerRef.current.coords.find(layer=>layer.options.className==='wayfinding-optional');
 assert.deepEqual(remaining.coords[0],mainRoad);
 f.exit();optionalLabel.events.click();assert.equal(f.layers.size,0);assert.equal(f.ctx.routeLayerRef.current,null);
});
