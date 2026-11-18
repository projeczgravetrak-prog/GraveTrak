import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import { formatReviewDate } from './documentReview.js';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../components/admin/mayor/CauseOfDeathDetails.jsx', import.meta.url), 'utf8')
  .replace("import('../../../utils/cmo/deathCertificateReader.js')", "Promise.resolve(require('certificate-reader'))");
const compiled = transformSync(source, { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);

async function fixture(overrides = {}, confirm, scanText = '') {
  const state = [], refs = [], effects = [], cleanups = [], queued = [], calls = [], module = { exports: {} };
  let cursor, refCursor, effectCursor, tree, changed;
  const props = { document: { id: 2, file_version: 'version-fixture', cause_of_death: { scan_status: 'unreadable', cause_of_death: '', extracted_cause: '', verified: false } },
    onDocumentUpdated(document) { props.document = document; }, onDirtyChange(value) { calls.push(['dirty', value]); },
    onSavingChange(value) { calls.push(['saving', value]); }, ...overrides };
  vm.runInNewContext(compiled, { module, exports: module.exports, AbortController, require: name => {
    if (name === 'react') return {
      useId: () => 'cause-fixture',
      useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], next => { const value = typeof next === 'function' ? next(state[index]) : next; if (value !== state[index]) changed = true; state[index] = value; }]; },
      useRef(initial) { const index = refCursor++; return refs[index] ||= { current: initial }; },
      useEffect(callback, dependencies) { const index = effectCursor++, previous = effects[index]; if (!previous || dependencies.some((value, i) => !Object.is(value, previous[i]))) { effects[index] = dependencies; queued.push(() => { cleanups[index]?.(); cleanups[index] = callback(); }); } },
    };
    if (name === 'certificate-reader') return { readDeathCertificate: async () => scanText };
    if (name.endsWith('api.js')) return {
      fetchBurialDocumentBlob: async id => { calls.push(['download', id]); return {}; },
      scanCertificateCause: async (id, version, text) => {
        calls.push(['scan', id, version, text]);
        return { document: { ...props.document, cause_of_death: { ...props.document.cause_of_death,
          scan_status: text ? 'extracted' : 'unreadable', extracted_cause: text } } };
      },
      confirmCertificateCause: async (...args) => {
      calls.push(['confirm', ...args]);
      if (confirm) return confirm(...args);
      return { document: { ...props.document, cause_of_death: { ...props.document.cause_of_death, cause_of_death: args[2], verified: Boolean(args[2]), source: 'manual', verified_by: 'Fixture reviewer' } } };
    } };
    if (name.endsWith('documentReview.js')) return { formatReviewDate };
    return require(name);
  } });
  function render() {
    let iterations = 0;
    do { changed = false; cursor = refCursor = effectCursor = 0; tree = module.exports.default(props); while (queued.length) queued.shift()(); } while (changed && ++iterations < 10);
  }
  render();
  for (let index = 0; index < 12; index++) await Promise.resolve();
  render();
  return { props, calls, render, html: () => renderToStaticMarkup(tree),
    find: predicate => nodes(tree).find(predicate),
    change(value) { nodes(tree).find(node => node.type === 'textarea').props.onChange({ target: { value } }); render(); },
    async click(label) { const node = nodes(tree).find(node => node.type === 'button' && textOf(node).startsWith(label)); assert.ok(node, 'Missing ' + label); await node.props.onClick(); render(); },
  };
}

test('an unreadable scan permits manual entry, records confirmation, and reports dirty state', async () => {
  const f = await fixture();
  assert.match(f.html(), /manual entry needed/);
  f.change('  Transcribed certificate cause  ');
  assert.ok(f.calls.some(call => call[0] === 'dirty' && call[1]));
  await f.click('Save & confirm');
  assert.deepEqual(f.calls.find(call => call[0] === 'confirm'), ['confirm', 2, 'version-fixture', 'Transcribed certificate cause']);
  assert.match(f.html(), /Verified/); assert.match(f.html(), /Entered manually/);
});

test('scan-result updates do not overwrite an in-progress staff transcription', async () => {
  const f = await fixture(); f.change('Staff draft');
  f.props.document = { ...f.props.document, cause_of_death: { scan_status: 'extracted', extracted_cause: 'Automatic suggestion' } };
  f.render();
  assert.equal(f.find(node => node.type === 'textarea').props.value, 'Staff draft');
});

test('failed saving preserves the draft and allows a retry', async () => {
  const f = await fixture({}, async () => { throw Error('Network unavailable'); });
  f.change('Staff draft'); await f.click('Save & confirm');
  assert.match(f.html(), /Network unavailable/);
  assert.equal(f.find(node => node.type === 'textarea').props.value, 'Staff draft');
  assert.equal(f.find(node => node.type === 'button').props.disabled, false);
});

test('closed applications expose saved values without editing or scan actions', async () => {
  const f = await fixture({ readOnly: true });
  assert.equal(f.find(node => node.type === 'textarea'), undefined);
  assert.equal(f.find(node => node.type === 'button'), undefined);
  assert.equal(f.calls.filter(call => call[0] === 'download').length, 0);
});

test('discarding edits restores the saved transcription', async () => {
  const f = await fixture(); f.change('Draft'); await f.click('Discard cause changes');
  assert.equal(f.find(node => node.type === 'textarea').props.value, '');
  assert.deepEqual(f.calls.filter(call => call[0] === 'dirty').at(-1), ['dirty', false]);
});

test('a replacement file releases the old unsaved-draft finalization guard', async () => {
  const f = await fixture(); f.change('Draft from previous file');
  f.props.document = { ...f.props.document, file_version: 'replacement-version' };
  f.render();
  assert.deepEqual(f.calls.filter(call => call[0] === 'dirty').at(-1), ['dirty', false]);
});

test('opening an old unreadable result reruns the reader and shows the new suggestion', async () => {
  const f = await fixture({}, undefined, 'Certificate transcription');
  assert.equal(f.calls.filter(call => call[0] === 'scan').length, 1);
  assert.equal(f.find(node => node.type === 'textarea').props.value, 'Certificate transcription');
  assert.match(f.html(), /For confirmation/);
  assert.doesNotMatch(f.html(), /Verified/);
});

test('a failed scan does not loop on result updates, and an explicit retry remains available', async () => {
  const f = await fixture();
  f.render(); f.render();
  assert.equal(f.calls.filter(call => call[0] === 'scan').length, 1);
  await f.click('Read certificate again');
  assert.equal(f.calls.filter(call => call[0] === 'scan').length, 2);
});

test('verified cause values are never automatically scanned again', async () => {
  const f = await fixture({ document: { id: 2, file_version: 'version-fixture',
    cause_of_death: { scan_status: 'unreadable', verified: true, cause_of_death: 'Staff-confirmed wording' } } });
  assert.equal(f.calls.filter(call => call[0] === 'download').length, 0);
  assert.equal(f.find(node => node.type === 'textarea').props.value, 'Staff-confirmed wording');
});
