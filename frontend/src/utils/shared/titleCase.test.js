import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { toTitleCase, titleCaseOnBlur } from './titleCase.js';

const examples = JSON.parse(readFileSync(new URL('./titleCase.examples.json', import.meta.url), 'utf8'));
test('shared name/address examples preserve meaningful casing, codes, punctuation and spacing', () => {
  for (const [input, kind, expected] of examples) {
    assert.equal(toTitleCase(input, kind), expected, JSON.stringify(input));
    assert.equal(toTitleCase(expected, kind), expected, `idempotent: ${input}`);
  }
});
test('blur updates the actual controlled value and accepts the field purpose', () => {
  let current;
  titleCaseOnBlur(value => { current = value; })({ target: { value: 'juan santos' } });
  assert.equal(current, 'Juan Santos');
  titleCaseOnBlur(value => { current = value; }, 'suffix')({ target: { value: 'iii' } });
  assert.equal(current, 'III');
});
