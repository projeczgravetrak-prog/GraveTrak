import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/cemetery/StaffMapViewControls.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const workspace = readFileSync(new URL('../../components/admin/legacy/LegacyAdminWorkspace.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const block = workspace.slice(workspace.indexOf('<StaffMapViewControls'));
const nodes = tree => React.isValidElement(tree) ? [tree, ...React.Children.toArray(tree.props.children).flatMap(nodes)] : [];
const hasClass = name => node => node.props.className?.split(' ').includes(name);
const callback = name => {
  const start = block.indexOf(`${name}={`) + `${name}={`.length;
  return block.slice(start, block.indexOf('\n                }}', start) + '\n                }'.length);
};

test('staff view controls retain cemetery, overview and location actions and hide while loading', () => {
  let open = false;
  const calls = [], module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return { ...React, useEffect() {}, useId: () => 'staff-controls', useRef: () => ({ current: null }), useState: () => [open, value => { open = typeof value === 'function' ? value(open) : value; }] };
    if (name.endsWith('.css')) return {};
    if (name.endsWith('CemeteryLayoutPreview.jsx')) return { CemeteryLayoutIllustration: () => null };
    return require(name);
  } });
  const props = { visible: true, cemetery: 'old', onCemeteryChange: code => calls.push(code), onOverview: () => calls.push('overview'), onLocate: () => calls.push('location') };
  const find = predicate => nodes(module.exports.default(props)).find(predicate);
  assert.equal(find(hasClass('staff-cemetery-options')).props.hidden, true);
  find(hasClass('staff-cemetery-trigger')).props.onClick();
  assert.equal(find(hasClass('staff-cemetery-options')).props.hidden, false);
  find(node => hasClass('staff-cemetery-preview')(node) && node.props['aria-pressed'] === true).props.onClick();
  assert.deepEqual(calls, []);
  find(hasClass('staff-cemetery-trigger')).props.onClick();
  find(node => hasClass('staff-cemetery-preview')(node) && node.props['aria-pressed'] === false).props.onClick();
  assert.equal(find(hasClass('staff-cemetery-options')).props.hidden, true);
  find(node => node.props['aria-label'] === 'Reset map view').props.onClick();
  find(node => node.props['aria-label'] === 'Show my location').props.onClick();
  assert.deepEqual(calls, ['new', 'overview', 'location']);
  props.visible = false;
  assert.equal(find(hasClass('staff-map-view-controls')).props.hidden, true);
});

test('manual cemetery switching clears the previous search marker and resets map filters', () => {
  const state = {};
  vm.runInNewContext(`(${callback('onCemeteryChange')})('new');`, {
    setStaffMapSearchTarget: value => state.search = value,
    setStaffMapStatusFilter: value => state.status = value,
    setStaffMapSectionFilter: value => state.section = value,
    setActiveAdminCemetery: value => state.cemetery = value,
  });
  assert.deepEqual(state, { search: null, status: 'all', section: 'all', cemetery: 'new' });
});

test('overview targets the selected cemetery and safely ignores a disposed map', () => {
  const source = block.match(/onOverview=\{([^\n]+)\}/)[1];
  for (const cemetery of ['old', 'new']) {
    const moves = [];
    const context = { activeAdminCemetery: cemetery, CEMETERY_CENTER: [14, 121], ANOTHER_CEMETERY_CENTER: [15, 122], adminMapRef: { current: { flyTo: (...args) => moves.push(args) } } };
    vm.runInNewContext(`(${source})();`, context);
    assert.deepEqual(moves[0][0], cemetery === 'old' ? context.CEMETERY_CENTER : context.ANOTHER_CEMETERY_CENTER);
    assert.equal(moves[0][1], 19);
    context.adminMapRef.current = null;
    vm.runInNewContext(`(${source})();`, context);
    assert.equal(moves.length, 1);
  }
});

test('location retains its action but ignores invalid coordinates and responses belonging to a previous map', () => {
  let success, failure;
  const moves = [], circles = [], notices = [];
  const map = { flyTo: (...args) => moves.push(args) };
  const context = { adminMapRef: { current: map }, showToast: message => notices.push(message),
    sanitizeLatLng: coords => coords.every(Number.isFinite) ? coords : null,
    navigator: { geolocation: { getCurrentPosition: (ok, error) => { success = ok; failure = error; } } },
    L: { circle: (coords, options) => ({ addTo: map => circles.push({ coords, options, map }) }) },
  };
  vm.runInNewContext(`(${callback('onLocate')})();`, context);
  success({ coords: { latitude: 14, longitude: 121 } });
  assert.deepEqual(Array.from(moves[0][0]), [14, 121]); assert.equal(circles[0].map, map);
  success({ coords: { latitude: NaN, longitude: 121 } });
  assert.equal(moves.length, 1); assert.match(notices.at(-1), /Unable to determine/);
  context.adminMapRef.current = null;
  success({ coords: { latitude: 14, longitude: 121 } }); failure();
  assert.equal(moves.length, 1); assert.equal(notices.length, 1);
});

test('staff detail action still opens its exact niche and preserves the maintenance editing restriction', () => {
  const detail = workspace.slice(workspace.indexOf('<StaffMapDetails'));
  const start = detail.indexOf('onManage={') + 'onManage={'.length;
  const source = detail.slice(start, detail.indexOf('\n                }} />', start) + '\n                }'.length);
  for (const status of ['occupied', 'maintenance']) {
    const state = {}, clicks = [];
    const record = { id: 'new-F4-C63-B', section: 'Section A', cemeteryMap: 'new', floor: 4, col: 63, status, name: 'Sample Person' };
    const context = { record, setActiveColumbariumMap: value => state.cemetery = value, setColumbariumSection: value => state.section = value,
      setColumbariumFilter: value => state.filter = value, setNicheFocusTarget: value => state.target = value,
      setSelectedPanel: value => state.panel = value, handleSlotClick: (...args) => clicks.push(args) };
    vm.runInNewContext(`(${source})(record);`, context);
    assert.equal(state.panel, 'panel-columbarium'); assert.equal(state.cemetery, 'new'); assert.equal(state.section, 'Section A');
    assert.equal(state.target.id, record.id); assert.equal(state.target.col, 63);
    assert.equal(clicks.length, status === 'maintenance' ? 0 : 1);
    if (clicks.length) assert.deepEqual(clicks[0], [record.id, 4, 63, status, record.name, record.section, 'new']);
  }
});
