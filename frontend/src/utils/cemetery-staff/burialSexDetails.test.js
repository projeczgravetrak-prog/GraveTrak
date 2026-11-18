import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/cemetery/BurialSexDetails.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];

function fixture(save = async () => ({ deceased_gender: 'F' })) {
  const state = [], requests = [], saved = [], busy = [], module = { exports: {} };
  const record = { id: 11, occupant: 'Historical fixture', location: 'Old Cemetery', deceased_gender: null, updated_at: '2026-11-13T01:00:00Z' };
  let cursor = 0, tree;
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], value => { state[index] = value; }]; } };
    if (name.endsWith('api.js')) return { saveBurialSexDetails: async (id, payload) => { requests.push({ id, payload }); return save(id, payload); } };
    return require(name);
  } });
  const render = () => { cursor = 0; tree = module.exports.default({ record, onSaved: result => saved.push(result), onCancel() {}, onSavingChange: value => busy.push(value) }); };
  const find = type => nodes(tree).find(node => node.type === type);
  render();
  return { requests, saved, busy, find, render, record, html: () => renderToStaticMarkup(tree),
    change(type, value) { find(type).props.onChange({ target: { value } }); render(); },
    async submit() { await find('form').props.onSubmit({ preventDefault() {} }); render(); },
  };
}

test('sex completion requires verified sex and a real source, then sends only those details', async () => {
  const f = fixture();
  await f.submit(); assert.equal(f.requests.length, 0); assert.match(f.html(), /Select the verified sex/);
  f.change('select', 'F'); f.change('textarea', '   ');
  await f.submit(); assert.equal(f.requests.length, 0);
  f.change('textarea', '  Cemetery register, page 12.  ');
  await f.submit();
  assert.equal(f.requests.length, 1); assert.equal(f.requests[0].id, 11);
  assert.deepEqual(JSON.parse(JSON.stringify(f.requests[0].payload)), {
    deceased_gender: 'F', source: 'Cemetery register, page 12.', expected_updated_at: f.record.updated_at,
  });
  assert.equal(f.saved[0].deceased_gender, 'F'); assert.deepEqual(f.busy, [true, false]);
});

test('failed saves retain the entered sex and source and report the error', async () => {
  const f = fixture(async () => { throw new Error('This record changed. Refresh before saving.'); });
  f.change('select', 'M'); f.change('textarea', 'Death certificate verified.');
  await f.submit();
  assert.match(f.html(), /This record changed/);
  assert.equal(f.find('select').props.value, 'M');
  assert.equal(f.find('textarea').props.value, 'Death certificate verified.');
  assert.equal(f.saved.length, 0); assert.deepEqual(f.busy, [true, false]);
});
