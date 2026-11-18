import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/shared/SecureDocumentPreview.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

async function fixture(mime = 'image/png', fetch = async () => ({ type: mime })) {
  const states = [], effects = [], revoked = [], opened = [], fetched = [], module = { exports: {} };
  const props = { document: { id: 1, mime_type: mime, document_type_display: 'Fixture certificate' }, variant: 'review' };
  let cursor, effectCursor, tree, urls = 0;
  vm.runInNewContext(compiled, { module, exports: module.exports,
    URL: { createObjectURL: () => `blob:review-${++urls}`, revokeObjectURL: url => revoked.push(url) },
    window: { open: (...args) => opened.push(args) },
    require: name => {
      if (name.endsWith('FullDocumentViewer.jsx')) return { __esModule: true, default: 'full-document-viewer' };
      if (name === 'react') return {
        useState(initial) { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => states[index] = typeof value === 'function' ? value(states[index]) : value]; },
        useEffect(fn, dependencies) { const index = effectCursor++, previous = effects[index]; if (!previous || dependencies.some((value, i) => value !== previous.dependencies[i])) { previous?.cleanup?.(); effects[index] = { dependencies, cleanup: fn() }; } },
      };
      if (name.endsWith('api.js')) return { fetchBurialDocumentBlob: id => { fetched.push(id); return fetch(id); } };
      return require(name);
    },
  });
  const render = () => { cursor = 0; effectCursor = 0; tree = module.exports.default(props); };
  const find = predicate => nodes(tree).find(predicate);
  render(); await flush(); render();
  return { props, find, fetched, revoked, opened, render, html: () => renderToStaticMarkup(tree),
    fullViewer: () => find(node => node.type === 'full-document-viewer'),
    closeFullViewer() { find(node => node.type === 'full-document-viewer').props.onClose(); render(); },
    async click(label) { const button = find(node => node.type === 'button' && (node.props['aria-label'] === label || textOf(node).startsWith(label))); assert.ok(button); button.props.onClick(); render(); await flush(); render(); },
    async select(id) { props.document = { ...props.document, id }; render(); await flush(); render(); },
    dispose() { effects.forEach(effect => effect.cleanup?.()); },
  };
}

test('protected image preview supports zoom and full document while cleaning up blob URLs', async () => {
  const f = await fixture();
  assert.deepEqual(f.fetched, [1]);
  assert.equal(f.find(node => node.type === 'img').props.src, 'blob:review-1');
  await f.click('Zoom in document');
  assert.equal(f.find(node => node.type === 'img').props.style.width, '100%');
  await f.click('Zoom in document');
  assert.equal(f.find(node => node.type === 'img').props.style.width, '125%');
  await f.click('Open full document');
  assert.equal(f.opened.length, 0);
  assert.equal(f.fullViewer().props.url, 'blob:review-1');
  assert.equal(f.fullViewer().props.mimeType, 'image/png');
  assert.deepEqual(f.fetched, [1], 'Expanded view reuses the authenticated file');
  f.closeFullViewer();
  assert.equal(f.fullViewer(), undefined);
  assert.equal(f.find(node => node.type === 'img').props.style.width, '125%');
  await f.select(2);
  assert.deepEqual(f.fetched, [1, 2]); assert.deepEqual(f.revoked, ['blob:review-1']);
  assert.equal(f.find(node => node.type === 'img').props.className, 'is-fit');
  f.dispose(); assert.deepEqual(f.revoked, ['blob:review-1', 'blob:review-2']);
});

test('PDF previews use the authenticated blob and have a descriptive frame title', async () => {
  const f = await fixture('application/pdf');
  const frame = f.find(node => node.type === 'iframe');
  assert.equal(frame.props.src, 'blob:review-1#navpanes=0');
  assert.equal(frame.props.title, 'Fixture certificate PDF preview');
  assert.equal(f.find(node => node.type === 'img'), undefined);
  await f.click('Open full document');
  assert.equal(f.fullViewer().props.mimeType, 'application/pdf');
  assert.equal(f.fullViewer().props.url, 'blob:review-1');
  assert.equal(f.opened.length, 0);
  f.dispose();
});

test('failed protected previews can retry without exposing an unprotected file URL', async () => {
  let count = 0;
  const f = await fixture('image/png', async () => { if (++count === 1) throw new Error('Preview is temporarily unavailable.'); return { type: 'image/png' }; });
  assert.match(f.html(), /Preview is temporarily unavailable/);
  assert.equal(f.find(node => node.type === 'img'), undefined);
  await f.click('Retry preview');
  assert.equal(count, 2);
  assert.equal(f.find(node => node.type === 'img').props.src, 'blob:review-1');
  assert.doesNotMatch(f.html(), /temporarily unavailable/);
  f.dispose();
});
