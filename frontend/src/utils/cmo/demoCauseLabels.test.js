import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url), module = { exports: {} };
const source = readFileSync(new URL('../../components/admin/mayor/CauseOfDeathDetails.jsx', import.meta.url), 'utf8');
vm.runInNewContext(transformSync(source, { loader: 'jsx', jsx: 'automatic', format: 'cjs' }).code, {
  module, exports: module.exports, require: name => name.endsWith('api.js') ? {}
    : name.endsWith('documentReview.js') ? { formatReviewDate: () => 'Demo timestamp' } : require(name),
});
const render = demo => renderToStaticMarkup(React.createElement(module.exports.default, {
  readOnly: true, document: { id: 1, file_version: 'fixture', cause_of_death: {
    cause_of_death: 'Pneumonia', verified: true, is_demo: demo, source: 'manual', verified_by: 'Reviewer',
  } },
}));

test('random demo causes are visibly synthetic and never attributed to staff or certificate transcription', () => {
  const html = render(true);
  assert.match(html, /Synthetic demo/);
  assert.match(html, /randomly assigned to a fictional record/);
  assert.match(html, /Not staff-verified medical information/);
  assert.doesNotMatch(html, /Confirmed by Reviewer|Read from certificate|Entered manually/);
  assert.doesNotMatch(html, /is-verified/);
});

test('ordinary confirmed reviews retain their existing attribution', () => {
  const html = render(false);
  assert.match(html, /Verified/);
  assert.match(html, /Entered manually/);
  assert.match(html, /Confirmed by Reviewer/);
  assert.doesNotMatch(html, /Synthetic demo/);
  assert.match(html, /is-verified/);
});
