import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as content from './staffReportContent.js';
import { staffReportFixture } from './staffReportFixture.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../../components/admin/cemetery/CurrentCemeteryReport.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);

test('staff report shows operational categories, period basis and saved age/sex coverage', () => {
  const state = [], module = { exports: {} };
  let cursor, tree;
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return { useMemo: fn => fn(), useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], value => state[index] = value]; } };
    if (name.endsWith('staffReportContent.js')) return content;
    return require(name);
  } });
  const report = staffReportFixture();
  const render = () => { cursor = 0; tree = module.exports.default({ report }); };
  const html = () => renderToStaticMarkup(tree);
  const click = title => { nodes(tree).find(node => node.type === 'button' && textOf(node).startsWith(title)).props.onClick(); render(); };
  render();
  assert.match(html(), /Selected period/); assert.match(html(), /Current niche inventory/);
  assert.match(html(), /no actual burial date/); assert.match(html(), /=Literal infant fixture/);
  assert.doesNotMatch(html(), /Applications approved|Appointments scheduled/);
  click('Pending verification'); assert.match(html(), /PENDING-1/); assert.doesNotMatch(html(), /=Literal infant fixture/);
  click('Niche inventory'); assert.match(html(), /Confirmed occupied/); assert.match(html(), /Assigned/);
  click('Age / sex analytics'); assert.match(html(), /all 3 completed burials/); assert.match(html(), /1 have no valid age/);
  assert.match(html(), /Age at death/); assert.doesNotMatch(html(), /NaN|Infinity/);
});

test('the shared report definitions preserve zero ages and unknown cemeteries', () => {
  const report = staffReportFixture(), categories = content.staffReportCategories(report.staff_operations);
  assert.deepEqual(categories.map(item => item.key), ['burials', 'sections', 'verification', 'maintenance', 'checks', 'age_sex']);
  const burials = categories[0];
  assert.equal(content.staffReportValue(burials.rows[0], burials.columns.find(col => col.key === 'age')), 0);
  assert.equal(content.staffReportValue(burials.rows[2], burials.columns.find(col => col.key === 'age')), 'Not recorded');
  assert.equal(content.cemeteryLabel('unknown'), 'Not recorded');
  assert.equal(content.sexLabel('unknown'), 'Not recorded');
});
