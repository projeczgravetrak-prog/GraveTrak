import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/shared/SecureDocumentPreview.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];

function fixture() {
  const state = [], dependencies = [], cleanups = [], effects = [], downloads = [], created = [], revoked = [];
  let cursor, effectCursor, tree;
  const props = { document: { id: 7, mime_type: 'image/png', file_version: 'first-file' }, variant: 'review' };
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports,
    URL: { createObjectURL(blob) { const url = 'blob:' + blob.label; created.push(url); return url; }, revokeObjectURL(url) { revoked.push(url); } },
    require: name => {
      if (name.endsWith('FullDocumentViewer.jsx')) return { __esModule: true, default: 'full-document-viewer' };
      if (name === 'react') return {
        useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next; }]; },
        useEffect(callback, next) { const index = effectCursor++; if (!dependencies[index] || next.some((value, i) => value !== dependencies[index][i])) { dependencies[index] = next; effects.push(() => { cleanups[index]?.(); cleanups[index] = callback(); }); } },
      };
      if (name.endsWith('api.js')) return { fetchBurialDocumentBlob: () => new Promise(resolve => downloads.push(resolve)) };
      return require(name);
    },
  });
  const render = () => { cursor = effectCursor = 0; tree = module.exports.default(props); while (effects.length) effects.shift()(); };
  render();
  return { props, downloads, created, revoked, render,
    image: () => nodes(tree).find(node => node.type === 'img'),
    async finish(index, label) { downloads[index]({ type: 'image/png', label }); await Promise.resolve(); await Promise.resolve(); render(); },
  };
}

test('replacing a file with the same type reloads the preview and revokes the old picture', async () => {
  const f = fixture(); await f.finish(0, 'original');
  assert.equal(f.image().props.src, 'blob:original');
  f.props.document = { ...f.props.document, file_version: 'replacement-file' }; f.render();
  assert.equal(f.downloads.length, 2);
  assert.deepEqual(f.revoked, ['blob:original']);
  await f.finish(1, 'replacement');
  assert.equal(f.image().props.src, 'blob:replacement');
});

test('a delayed response for a previous file cannot replace the new preview', async () => {
  const f = fixture();
  f.props.document = { ...f.props.document, file_version: 'replacement-file' }; f.render();
  await f.finish(1, 'replacement'); await f.finish(0, 'old-late-response');
  assert.equal(f.image().props.src, 'blob:replacement');
  assert.deepEqual(f.created, ['blob:replacement']);
});
