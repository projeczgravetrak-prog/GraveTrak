import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as review from './documentReview.js';
import { REQUIRED_DOCUMENTS } from '../../data/burialRequirements.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/mayor/DocumentCompletenessReview.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);
const docs = status => REQUIRED_DOCUMENTS.map((item, index) => ({ id: index + 1, document_type: item.key, document_type_display: item.label, verification_status: status, verification_note: '', file_name: `${item.key}.pdf`, mime_type: 'application/pdf' }));

function fixture(overrides = {}) {
  const state = [], refs = [], calls = [], module = { exports: {} };
  let cursor, refCursor, tree;
  const props = { application: { id: 9, application_id: 'REVIEW-FIXTURE', applicant_name: 'Fixture applicant', deceased_name: 'Fixture infant', deceased_age: 0, deceased_gender: 'F', client_age: 21, documents: docs('pending_review') },
    onClose() { calls.push(['close']); }, onReview: async (doc, status, note) => { calls.push([doc.id, status, note]); props.application = { ...props.application, documents: props.application.documents.map(item => item.id === doc.id ? { ...item, verification_status: status, verification_note: note } : item) }; },
    onFinalize: async () => calls.push(['finalize']), ...overrides };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return { useId: () => 'review-fixture', useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = typeof value === 'function' ? value(state[index]) : value]; }, useRef(initial) { const index = refCursor++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; } };
    if (name.endsWith('Modal.jsx')) return { __esModule: true, default: props => React.createElement('section', { role: 'dialog', 'data-busy': props.busy }, React.createElement('h2', {}, props.title), props.children) };
    if (name.endsWith('SecureDocumentPreview.jsx')) return { __esModule: true, default: props => React.createElement('div', { 'data-document-id': props.document.id }, 'Protected document preview') };
    if (name.endsWith('CauseOfDeathDetails.jsx')) return { __esModule: true, default: props => React.createElement('div', { 'data-cause-review': true, 'data-read-only': props.readOnly }, 'Cause of death') };
    if (name.endsWith('documentReview.js')) return review;
    if (name.endsWith('.css')) return {};
    return require(name);
  } });
  const render = () => { cursor = 0; refCursor = 0; tree = module.exports.default(props); };
  const find = predicate => nodes(tree).find(predicate);
  const button = label => find(node => node.type === 'button' && (textOf(node).startsWith(label) || node.props['aria-label'] === label));
  render();
  return { props, calls, render, find, button, nodes: () => nodes(tree), html: () => renderToStaticMarkup(tree),
    async click(label) { const node = button(label); assert.ok(node, `Missing button: ${label}`); await node.props.onClick(); render(); },
    note(value) { find(node => node.type === 'textarea').props.onChange({ target: { value } }); render(); },
  };
}

test('the review shows one protected preview, all requirements and a correct infant age', async () => {
  const f = fixture();
  assert.equal(f.nodes().filter(node => node.props['data-document-id']).length, 1);
  assert.match(f.html(), /0 years/); assert.match(f.html(), /Applicant &amp; burial information/);
  assert.equal(f.button('Finalize Review').props.disabled, true);
  await f.click('Next document');
  assert.equal(f.find(node => node.props['data-document-id']).props['data-document-id'], 2);
  await f.click('Previous document');
  assert.equal(f.find(node => node.props['data-document-id']).props['data-document-id'], 1);
});

test('mark complete updates progress from saved document data and permits finalization only after the final requirement', async () => {
  const documents = docs('complete'); documents[0].verification_status = 'pending_review';
  const f = fixture({ application: { id: 9, documents } });
  assert.equal(f.button('Finalize Review').props.disabled, true);
  await f.click('Mark complete');
  assert.deepEqual(f.calls[0], [1, 'complete', '']);
  assert.equal(f.find(node => node.props.role === 'progressbar').props['aria-valuenow'], 6);
  assert.equal(f.find(node => node.props['data-document-id']).props['data-document-id'], 2);
  assert.equal(f.button('Done — Continue').props.disabled, false);
  await f.click('Done — Continue'); assert.deepEqual(f.calls.at(-1), ['finalize']);
});

test('correction notes require content, persist across selection, and block finalization until saved', async () => {
  const documents = docs('complete');
  const f = fixture({ application: { id: 9, documents } });
  await f.click('Needs correction');
  assert.equal(f.button('Save correction').props.disabled, true);
  f.note('   '); assert.equal(f.button('Save correction').props.disabled, true);
  f.note('  Upload a clear scan of the full certificate.  ');
  assert.equal(f.button('Done — Continue').props.disabled, true);
  await f.click('Next document'); await f.click('Previous document');
  assert.match(f.html(), /Upload a clear scan/);
  await f.click('Save correction');
  assert.deepEqual(f.calls[0], [1, 'needs_correction', 'Upload a clear scan of the full certificate.']);
  assert.equal(f.button('Finalize Review').props.disabled, false);
  await f.click('Finalize Review'); assert.deepEqual(f.calls.at(-1), ['finalize']);
});

test('cancel discards an unsaved correction and restores the original readiness', async () => {
  const f = fixture({ application: { id: 9, documents: docs('complete') } });
  await f.click('Needs correction'); f.note('Draft');
  await f.click('Cancel');
  assert.equal(f.find(node => node.type === 'textarea'), undefined);
  assert.equal(f.button('Done — Continue').props.disabled, false);
  assert.equal(f.calls.length, 0);
});

test('a failed save keeps the correction draft and displays an error', async () => {
  const f = fixture({ onReview: async () => { throw new Error('Could not save document review.'); } });
  await f.click('Needs correction'); f.note('A clearer photo is needed.');
  await f.click('Save correction');
  assert.match(f.html(), /Could not save document review/);
  assert.match(f.html(), /A clearer photo is needed/);
  assert.equal(f.button('Save correction').props.disabled, false);
});

test('missing requirements have an explicit state and cannot be marked complete', async () => {
  const f = fixture({ application: { id: 9, documents: [] } });
  assert.match(f.html(), /This requirement has not been uploaded/);
  assert.equal(f.nodes().filter(node => node.props['data-document-id']).length, 0);
  assert.equal(f.button('Mark complete'), undefined);
  assert.equal(f.button('Finalize Review').props.disabled, true);
  assert.equal(f.find(node => node.props.role === 'progressbar').props['aria-valuemax'], 6);
});

test('double-clicking a review action sends one request while saving', async () => {
  let finish, calls = 0;
  const f = fixture({ onReview: () => { calls++; return new Promise(resolve => { finish = resolve; }); } });
  const action = f.button('Mark complete').props.onClick;
  const first = action(); const second = action();
  f.render(); assert.equal(calls, 1); assert.equal(f.button('Saving…').props.disabled, true);
  finish(); await Promise.all([first, second]);
  f.render(); assert.equal(calls, 1);
});
test('closed applications show details, closure reason and saved documents without processing actions', async () => {
  for (const status of ['cancelled', 'rejected']) {
    const documents = docs('complete').map((document, index) => ({ ...document, verification_note: index === 0 ? 'Saved verification note' : '' }));
    const f = fixture({ application: { id: 20, application_id: 'CLOSED-FIXTURE', applicant_name: 'Fixture applicant', deceased_name: 'Fixture deceased', status, cancellation_reason: 'Applicant withdrew this request.', documents } });
    assert.match(f.html(), /Application Details/); assert.match(f.html(), /Applicant withdrew this request/); assert.match(f.html(), /Saved verification note/);
    assert.equal(f.button('Mark complete'), undefined); assert.equal(f.button('Marked complete'), undefined); assert.equal(f.button('Needs correction'), undefined);
    assert.equal(f.button('Done'), undefined); assert.equal(f.button('Finalize Review'), undefined);
    assert.match(f.html(), /data-document-id/); await f.click('Next document'); assert.equal(f.calls.length, 0);
    await f.click('Close'); assert.deepEqual(f.calls, [['close']]);
  }
});
