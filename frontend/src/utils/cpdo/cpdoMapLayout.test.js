import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const workspace = readFileSync(new URL('../../components/admin/legacy/LegacyAdminWorkspace.jsx', import.meta.url), 'utf8');
const controls = readFileSync(new URL('../../components/admin/cpdo/CPDOMapControls.css', import.meta.url), 'utf8');
const legacy = workspace.match(/\n        \.map-fab \{[^}]+\}/)[0];
const toolbarSelector = '#panel-planning .map-fab.cpdo-map-controls';

// Resolve the conflicting placement rules, including importance, specificity,
// source order and breakpoints. This catches the reported inherited left:16px
// conflict without claiming to simulate browser painting or full CSS layout.
function placement(viewport, legacyLast = true) {
  const winners = new Map();
  const sheets = legacyLast ? [controls, legacy] : [legacy, controls];
  for (const css of sheets) postcss.parse(css).walkRules(rule => {
    if (![toolbarSelector, '.map-fab'].includes(rule.selector)) return;
    for (let parent = rule.parent; parent; parent = parent.parent) {
      if (parent.type !== 'atrule' || parent.name !== 'media') continue;
      const min = parent.params.match(/min-width:\s*(\d+)px/), max = parent.params.match(/max-width:\s*(\d+)px/);
      if (min && viewport < Number(min[1]) || max && viewport > Number(max[1])) return;
    }
    for (const declaration of rule.nodes.filter(node => node.type === 'decl')) {
      const priority = (declaration.important ? 1000 : 0) + (rule.selector === toolbarSelector ? 102 : 1);
      if (priority >= (winners.get(declaration.prop)?.priority ?? -1)) winners.set(declaration.prop, { priority, value: declaration.value });
    }
  });
  return Object.fromEntries([...winners].map(([property, winner]) => [property, winner.value]));
}

test('desktop toolbar stays on the right of the capacity legend even when legacy important styles load last', () => {
  for (const legacyLast of [true, false]) {
    const style = placement(1352, legacyLast);
    assert.equal(style.left, 'auto'); assert.equal(style.right, '16px'); assert.equal(style.top, '16px');
    assert.equal(style.padding, '3px'); assert.equal(style['border-radius'], '14px');
    const toolbarLeft = 1338 - parseFloat(style.right) - parseFloat(style.width);
    const toolbarBottom = parseFloat(style.top) + 44 + 2 * parseFloat(style.padding) + 2;
    assert.ok(toolbarLeft > 16 + 260, 'Toolbar must be clear of the top-left legend');
    assert.ok(toolbarBottom + 12 <= 80, 'Keep a 12px gap above the Zones panel');
  }
});

test('mobile toolbar retains its right anchor and compact padding across the breakpoint', () => {
  for (const width of [375, 768]) {
    const style = placement(width);
    assert.equal(style.left, 'auto'); assert.equal(style.right, '12px'); assert.equal(style.top, '10px');
    assert.equal(style.padding, '3px');
  }
  assert.equal(placement(769).right, '16px');
});
