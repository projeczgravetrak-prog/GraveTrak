import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/PublicMapControls.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = tree => React.isValidElement(tree) ? [tree, ...React.Children.toArray(tree.props.children).flatMap(nodes)] : [];
const hasClass = name => node => node.props.className?.split(' ').includes(name);

// Run the component's actual callbacks/effects with deterministic hook and DOM
// doubles. This covers menu state and cleanup, not browser layout or painting.
function fixture() {
  let cursor, dirty, tree, focused;
  const hooks = [], effects = [], elements = new Map(), listeners = new Map(), changes = [], calls = [];
  const props = { visible: true, cemetery: 'old', selectionKey: null, basemapTargetRef: { current: null }, onCemeteryChange: code => changes.push(code), onLocate: () => calls.push('location'), onResetView: () => calls.push('reset'), guide: React.createElement('button', { className: 'test-guide' }, 'Guide') };
  const react = { ...React,
    useState(initial) { const index = cursor++; if (!(index in hooks)) hooks[index] = initial; return [hooks[index], value => { const next = typeof value === 'function' ? value(hooks[index]) : value; if (!Object.is(next, hooks[index])) { hooks[index] = next; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; return hooks[index] ||= { current: initial }; },
    useId() { cursor++; return 'map-controls'; },
    useEffect(fn, deps) { const index = cursor++; const previous = effects[index]; if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) effects[index] = { fn, deps, cleanup: previous?.cleanup, pending: true }; },
  };
  react.useLayoutEffect = react.useEffect;
  const document = {
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); if (!listeners.get(name)?.size) listeners.delete(name); },
  };
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, document,
    ResizeObserver: class { observe() {} disconnect() {} },
    require: name => name === 'react' ? react : name.endsWith('.css') ? {} : name.endsWith('CemeteryLayoutPreview.jsx') ? { CemeteryLayoutIllustration: () => null } : require(name),
  });
  const commit = (node, path = 'root', parent = null) => {
    if (!React.isValidElement(node)) return;
    let element = elements.get(path);
    if (!element) {
      element = { parent, node, children: [], focus() { focused = this; }, contains(target) { for (let item = target; item; item = item.parent) if (item === this) return true; return false; },
        closest: () => ({ style: { setProperty() {}, removeProperty() {} } }), getBoundingClientRect: () => ({ height: 52 }),
        querySelector() { return this.children.flatMap(child => [child, ...descendants(child)]).find(child => child.node.type === 'button'); },
      };
      elements.set(path, element);
    }
    element.node = node; element.children = []; parent?.children.push(element);
    if (typeof node.ref === 'function') node.ref(element); else if (node.ref) node.ref.current = element;
    React.Children.toArray(node.props.children).forEach((child, i) => commit(child, `${path}.${i}`, element));
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const render = () => {
    for (let pass = 0; pass < 5; pass++) {
      dirty = false; cursor = 0; tree = module.exports.default(props); commit(tree);
      for (const effect of effects) if (effect?.pending) { effect.pending = false; effect.cleanup?.(); effect.cleanup = effect.fn(); }
      if (!dirty) return tree;
    }
    throw new Error('Component did not settle');
  };
  const find = predicate => nodes(tree).find(predicate);
  render();
  return { props, changes, calls, listeners, render, find,
    click(predicate) { find(predicate).props.onClick(); render(); },
    fire(name, event) { for (const fn of [...(listeners.get(name) || [])]) fn(event); render(); },
    get focused() { return focused?.node; },
    dispose() { effects.forEach(effect => effect?.cleanup?.()); },
  };
}

test('toolbar starts collapsed, opens one chooser at a time, and Escape restores its trigger', () => {
  const f = fixture();
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, true);
  assert.equal(f.find(hasClass('public-map-more')).props.hidden, true);
  f.click(hasClass('cemetery-menu-trigger'));
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, false);
  f.click(node => node.props['aria-label'] === 'More map options' && node.type === 'button');
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, true);
  assert.equal(f.find(hasClass('public-map-more')).props.hidden, false);
  f.fire('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(f.find(hasClass('public-map-more')).props.hidden, true);
  assert.equal(f.focused.props['aria-label'], 'More map options');
  assert.equal(f.listeners.size, 0); f.dispose();
});

test('cemetery choice, location, reset, and Guide retain their actions and close the popup', () => {
  const f = fixture();
  f.click(hasClass('cemetery-menu-trigger'));
  f.click(node => hasClass('cemetery-preview-tile')(node) && node.props['aria-pressed'] === false);
  assert.deepEqual(f.changes, ['new']);
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, true);
  f.click(node => node.props['aria-label'] === 'My location');
  f.click(node => node.type === 'button' && node.props['aria-label'] === 'More map options');
  f.click(hasClass('public-map-menu-row'));
  assert.deepEqual(f.calls, ['location', 'reset']);
  f.click(node => node.type === 'button' && node.props['aria-label'] === 'More map options');
  f.find(hasClass('test-guide')).props.onOpen(); f.render();
  assert.equal(f.find(hasClass('public-map-more')).props.hidden, true);
  assert.ok(f.find(hasClass('test-guide')), 'Guide remains mounted so its dialog can stay open');
  f.dispose();
});

test('plot selection, map clicks and hiding during loading dismiss popups and clean up listeners', () => {
  const f = fixture();
  f.click(hasClass('cemetery-menu-trigger'));
  f.props.selectionKey = 'another-plot'; f.render();
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, true);
  f.click(hasClass('cemetery-menu-trigger')); f.fire('pointerdown', { target: {} });
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, true);
  f.click(hasClass('cemetery-menu-trigger')); f.props.visible = false; f.render();
  assert.equal(f.find(hasClass('visitor-map-tools')).props.hidden, true);
  assert.equal(f.find(hasClass('visitor-basemap-dock')).props.hidden, true);
  f.props.visible = true; f.render();
  assert.equal(f.find(hasClass('visitor-map-options')).props.hidden, true);
  f.click(hasClass('cemetery-menu-trigger')); f.dispose();
  assert.equal(f.listeners.size, 0);
});
