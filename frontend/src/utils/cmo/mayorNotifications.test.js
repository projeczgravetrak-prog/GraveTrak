import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';

const require = createRequire(import.meta.url);
const workspace = readFileSync(new URL('../../components/admin/legacy/LegacyAdminWorkspace.jsx', import.meta.url), 'utf8');
const handler = (start, end) => workspace.slice(workspace.indexOf(`  const ${start} =`), workspace.indexOf(`  const ${end} =`, workspace.indexOf(`  const ${start} =`)));
const reviewHandler = handler('handleViewDocuments', 'handleDocumentReview');
const noticeHandler = handler('openMayorNotification', 'todayStr');
const compiled = transformSync(readFileSync(new URL('../../components/admin/mayor/MayorNotifications.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : node == null ? '' : String(node);
const record = { id: 25, application_id: 'BUR-NOTIFICATION-25', applicant_name: 'Notification fixture applicant' };
const pendingNotice = { id: 'pending-25', kind: 'pending', record, title: 'New Burial Application', message: 'A fixture application is ready for review.', action: 'View application' };

function navigationFixture(overrides = {}) {
  const state = { panel: 'panel-approvals', tab: 'pending', search: 'Unrelated application', filters: { from: '2026-01-01', to: '2026-01-02' }, page: 4, notifOpen: true, cancelledNotifs: [{ id: 25 }, { id: 26 }] }, fetches = [], toasts = [];
  const fullApp = { ...record, documents: [{ id: 71 }], document_completeness: { required_count: 3 } };
  const bindings = {
    fetchBurialApplication: async id => { fetches.push(id); return fullApp; },
    setSelectedAppForDocs: value => { state.application = value; }, setRejectReason: value => { state.rejectReason = value; }, setIsDocumentsModalOpen: value => { state.documentsOpen = value; },
    showToast: (...args) => toasts.push(args),
    changeApplicationSearch: value => { state.search = value; state.page = 1; }, changeApplicationFilters: value => { state.filters = value; state.page = 1; },
    setSelectedPanel: value => { state.panel = value; }, setAppTab: value => { state.tab = value; }, setNotifOpen: value => { state.notifOpen = value; },
    setActiveColumbariumMap: value => { state.cemetery = value; }, getRecordCemetery: row => row.cemetery_code,
    setArchiveTab: value => { state.archiveTab = value; },
    setTransferRecordView: value => { state.transferView = value; }, setReplyMessage: value => { state.reply = value; }, setViewSupportMsg: value => { state.transfer = value; },
    cancelledNotifs: state.cancelledNotifs, setCancelledNotifs: value => { state.cancelledNotifs = value; },
    ...overrides,
  };
  const open = vm.runInNewContext(`(() => { ${reviewHandler}\n${noticeHandler}\nreturn openMayorNotification; })()`, bindings);
  return { open, state, fetches, toasts, fullApp };
}

function menuFixture(onOpen) {
  const state = [], refs = [], module = { exports: {} };
  let cursor, refCursor, tree;
  const props = { open: true, notices: [pendingNotice], containerRef: { current: null }, onOpen, onClose() {}, onToggle() {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return {
      useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = typeof value === 'function' ? value(state[index]) : value]; },
      useRef(initial) { const index = refCursor++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; }, useEffect() {},
    };
    if (name.endsWith('.css')) return {};
    return require(name);
  } });
  const render = () => { cursor = 0; refCursor = 0; tree = module.exports.default(props); };
  const item = () => nodes(tree).find(node => node.type === 'button' && node.props['data-notice-kind'] === 'pending');
  render();
  return { props, render, item, html: () => renderToStaticMarkup(tree) };
}

test('View application opens the exact application review even when already on the Pending stage', async () => {
  const f = navigationFixture();
  assert.equal(await f.open(pendingNotice), true);
  assert.deepEqual(f.fetches, [25]); assert.equal(f.state.application, f.fullApp); assert.equal(f.state.documentsOpen, true);
  assert.equal(f.state.search, 'BUR-NOTIFICATION-25'); assert.equal(f.state.page, 1); assert.equal(f.state.filters.from, ''); assert.equal(f.state.filters.to, '');
  assert.equal(f.state.panel, 'panel-approvals'); assert.equal(f.state.tab, 'pending'); assert.equal(f.state.notifOpen, false);
});

test('opening from another panel loads current server details rather than the notification snapshot', async () => {
  const f = navigationFixture(); f.state.panel = 'panel-mayor-dash';
  await f.open(pendingNotice);
  assert.equal(f.state.application.documents[0].id, 71); assert.notEqual(f.state.application, pendingNotice.record);
  assert.equal(f.state.panel, 'panel-approvals'); assert.equal(f.state.documentsOpen, true);
});

test('failed detail loads keep the notification retryable and do not open an empty review', async () => {
  const f = navigationFixture({ fetchBurialApplication: async () => { throw new Error('Application is unavailable'); } });
  assert.equal(await f.open(pendingNotice), false);
  assert.equal(f.state.notifOpen, true); assert.equal(f.state.documentsOpen, undefined);
  assert.match(f.toasts[0][0], /Application is unavailable/); assert.equal(f.toasts[0][1], 'error');
});

test('transfer notifications open their request details and select the matching open or closed view', async () => {
  for (const resolved of [false, true]) {
    const f = navigationFixture(), request = { id: 31, appId: 'BUR-TRANSFER-31', user: 'Fixture applicant', resolved };
    await f.open({ kind: 'transfer', record: request });
    assert.equal(f.state.tab, 'transfer'); assert.equal(f.state.transfer, request); assert.equal(f.state.transferView, resolved ? 'closed' : 'open');
    assert.equal(f.state.reply, ''); assert.equal(f.state.search, request.appId); assert.equal(f.fetches.length, 0);
  }
});

test('cancelled application notices select the referenced application and retain other notices', async () => {
  const f = navigationFixture(); await f.open({ kind: 'cancelled', record: { id: 25, appId: 'BUR-CLOSED-25' } });
  assert.equal(f.state.tab, 'cancelled'); assert.equal(f.state.search, 'BUR-CLOSED-25');
  assert.deepEqual(f.state.cancelledNotifs.map(row => row.id), [26]); assert.deepEqual(f.fetches, [25]); assert.equal(f.state.documentsOpen, true);
});

test('a cancelled notice is retained when its application could not be loaded', async () => {
  const f = navigationFixture({ fetchBurialApplication: async () => { throw new Error('Unavailable'); } });
  assert.equal(await f.open({ kind: 'cancelled', record: { id: 25, appId: 'BUR-CLOSED-25' } }), false);
  assert.equal(f.state.notifOpen, true); assert.deepEqual(f.state.cancelledNotifs.map(row => row.id), [25, 26]); assert.equal(f.state.documentsOpen, undefined);
});

test('assigned and archived niche notices retain their existing destinations', async () => {
  const f = navigationFixture(); await f.open({ kind: 'assigned', record: { cemetery_code: 'new' } });
  assert.equal(f.state.panel, 'panel-columbarium-records'); assert.equal(f.state.cemetery, 'new');
  await f.open({ kind: 'cleared', record: {} }); assert.equal(f.state.panel, 'panel-archive'); assert.equal(f.state.archiveTab, 'columbarium');
});

test('notification click shows loading, prevents repeated requests, and completes the application open', async () => {
  let finish, requests = 0;
  const navigation = navigationFixture({ fetchBurialApplication: () => { requests++; return new Promise(resolve => { finish = resolve; }); } });
  const menu = menuFixture(navigation.open), originalButton = menu.item();
  const opening = originalButton.props.onClick();
  originalButton.props.onClick(); menu.render();
  assert.equal(requests, 1); assert.equal(menu.item().props.disabled, true); assert.equal(menu.item().props['aria-busy'], true); assert.match(menu.html(), /Opening\.\.\./);
  finish(navigation.fullApp); await opening; menu.render();
  assert.equal(navigation.state.documentsOpen, true); assert.equal(navigation.state.notifOpen, false); assert.equal(menu.item().props.disabled, false);
});

test('failed opens show an error and a second click can successfully retry', async () => {
  let attempts = 0;
  const navigation = navigationFixture({ fetchBurialApplication: async () => { if (++attempts === 1) throw new Error('Temporary failure'); return record; } });
  const menu = menuFixture(navigation.open);
  await menu.item().props.onClick(); menu.render();
  assert.match(menu.html(), /role="alert"/); assert.match(menu.html(), /This application could not be opened/); assert.equal(menu.item().props.disabled, false);
  await menu.item().props.onClick(); menu.render();
  assert.equal(attempts, 2); assert.equal(navigation.state.documentsOpen, true); assert.doesNotMatch(menu.html(), /This application could not be opened/);
});

test('unexpected open errors are visible and do not leave the notification buttons stuck', async () => {
  const menu = menuFixture(async () => { throw new Error('Please refresh this notification'); });
  await menu.item().props.onClick(); menu.render();
  assert.match(menu.html(), /Please refresh this notification/); assert.equal(menu.item().props.disabled, false); assert.equal(menu.item().props['aria-busy'], false);
});
