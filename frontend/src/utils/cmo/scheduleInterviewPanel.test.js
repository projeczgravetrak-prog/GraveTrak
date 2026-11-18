import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as scheduling from './interviewScheduling.js';

const require = createRequire(import.meta.url);
const compiled = transformSync(readFileSync(new URL('../../components/admin/mayor/ScheduleInterviewModal.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const nodes = node => React.isValidElement(node) ? [node, ...(typeof node.type === 'function' ? nodes(node.type(node.props)) : React.Children.toArray(node.props.children).flatMap(nodes))] : [];
const textOf = node => React.isValidElement(node) ? React.Children.toArray(node.props.children).map(textOf).join('') : String(node);
const now = new Date('2026-11-13T01:00:00Z');
const slots = [{ date: '2026-11-14', time: '09:00', duration_minutes: 5 }, { date: '2026-11-14', time: '09:05', duration_minutes: 5 }];

function fixture(overrides = {}) {
  const states = [], refs = [], module = { exports: {} }, requests = [], saved = [];
  let cursor, refCursor, tree, mounted = false;
  const props = { application: { id: 12, application_id: 'APPOINTMENT-FIXTURE', applicant_name: 'Fixture applicant', deceased_name: 'Fixture deceased' }, onClose() {}, onSave: async value => saved.push(value), ...overrides.props };
  const api = { fetchAvailableAppointmentSlots: async (...args) => { requests.push(args); return { slots }; }, ...overrides.api };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: name => {
    if (name === 'react') return {
      useId: () => 'schedule-fixture', useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], value => states[index] = typeof value === 'function' ? value(states[index]) : value]; },
      useRef(initial) { const index = refCursor++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; }, useEffect(fn) { if (!mounted) fn(); },
    };
    if (name.endsWith('Modal.jsx')) return { __esModule: true, default: props => React.createElement('section', { role: 'dialog' }, React.createElement('h2', {}, props.title), props.children) };
    if (name.endsWith('api.js')) return api;
    if (name.endsWith('interviewScheduling.js')) return { ...scheduling,
      initialInterviewDraft: app => scheduling.initialInterviewDraft(app, now),
      interviewDateWindow: () => scheduling.interviewDateWindow(now), interviewDraftError: draft => scheduling.interviewDraftError(draft, now),
    };
    if (name.endsWith('.css')) return {};
    return require(name);
  } });
  const render = () => { cursor = 0; refCursor = 0; tree = module.exports.default(props); mounted = true; };
  const find = predicate => nodes(tree).find(predicate);
  const button = label => find(node => node.type === 'button' && textOf(node).startsWith(label));
  render();
  return { saved, requests, props, api, render, find, button, html: () => renderToStaticMarkup(tree),
    async click(label) { assert.ok(button(label)); await button(label).props.onClick(); render(); },
    change(suffix, value) { find(node => node.props.id?.endsWith(suffix)).props.onChange({ target: { value } }); render(); },
    async submit() { await find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); render(); },
  };
}

test('the new schedule layout shows a live summary and preserves details until confirmation', async () => {
  const f = fixture();
  assert.match(f.html(), /APPOINTMENT-FIXTURE/); assert.match(f.html(), /APPOINTMENT SUMMARY/);
  assert.match(f.html(), /Choose a time/); assert.equal(f.saved.length, 0);
  f.change('-time', '10:15'); f.change('-location', '  CMO Interview Room 2  ');
  assert.match(f.html(), /10:15 AM/); assert.match(f.html(), /CMO Interview Room 2/);
  await f.submit(); assert.equal(f.saved.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(f.saved[0])), {
    date: '2026-11-14', time: '10:15', duration_minutes: 5, location: 'CMO Interview Room 2', notes: 'Please bring original copies of all uploaded documents.',
  });
});

test('available slots can be inspected and selected without booking or notifying', async () => {
  const f = fixture();
  await f.click('View available times');
  assert.deepEqual(f.requests[0], [12, '2026-11-14', 1]);
  assert.match(f.html(), /2 slots/); await f.click('9:05 AM');
  assert.equal(f.find(node => node.props.id?.endsWith('-time')).props.value, '09:05');
  assert.equal(f.saved.length, 0); await f.submit(); assert.equal(f.saved.length, 1);
});

test('finding the next available appointment selects a time and still requires final confirmation', async () => {
  const f = fixture(); await f.click('Find next available');
  assert.deepEqual(f.requests[0], [12, '2026-11-13', 8]);
  assert.equal(f.find(node => node.props.id?.endsWith('-date')).props.value, '2026-11-14');
  assert.equal(f.find(node => node.props.id?.endsWith('-time')).props.value, '09:00');
  assert.match(f.html(), /then confirm to save/); assert.equal(f.saved.length, 0);
});

test('changed dates clear selected times and ignore an old availability response', async () => {
  let finish;
  const f = fixture({ api: { fetchAvailableAppointmentSlots: () => new Promise(resolve => { finish = resolve; }) } });
  f.change('-time', '09:00');
  const pending = f.click('View available times');
  f.change('-date', '2026-11-17');
  finish({ slots }); await pending;
  assert.equal(f.find(node => node.props.id?.endsWith('-time')).props.value, '');
  assert.doesNotMatch(f.html(), /2 slots/); assert.equal(f.saved.length, 0);
});

test('validation and server save errors retain the entered information for correction', async () => {
  const f = fixture({ props: { onSave: async () => { throw new Error('This slot is no longer available.'); } } });
  await f.submit(); assert.match(f.html(), /Choose an interview time/);
  f.change('-time', '12:05'); await f.submit(); assert.match(f.html(), /lunch break/);
  f.change('-time', '09:00'); f.change('-notes', 'Bring the original certificate.'); await f.submit();
  assert.match(f.html(), /This slot is no longer available/);
  assert.equal(f.find(node => node.props.id?.endsWith('-notes')).props.value, 'Bring the original certificate.');
  assert.equal(f.button('Set Schedule').props.disabled, false);
});

test('empty availability and read failures have clear states', async () => {
  const empty = fixture({ api: { fetchAvailableAppointmentSlots: async () => ({ slots: [] }) } });
  await empty.click('View available times'); assert.match(empty.html(), /No available times for this date/);
  const failed = fixture({ api: { fetchAvailableAppointmentSlots: async () => { throw new Error('Calendar unavailable.'); } } });
  await failed.click('View available times'); assert.match(failed.html(), /Calendar unavailable/);
  assert.equal(failed.saved.length, 0);
});

test('rescheduling uses the saved date, time, location and instructions', () => {
  const f = fixture({ props: { application: { id: 12, interview_info: { id: 22, status: 'scheduled', scheduled_date: '2026-11-16', scheduled_time: '14:35:00', location: 'CMO Room 2', notes: 'Saved instructions.' } } } });
  assert.match(f.html(), /Reschedule Interview/); assert.ok(f.button('Save Changes & Notify'));
  assert.equal(f.find(node => node.props.id?.endsWith('-date')).props.value, '2026-11-16');
  assert.equal(f.find(node => node.props.id?.endsWith('-time')).props.value, '14:35');
  assert.equal(f.find(node => node.props.id?.endsWith('-notes')).props.value, 'Saved instructions.');
});

test('repeated confirm clicks submit only one booking', async () => {
  let finish, count = 0;
  const f = fixture({ props: { onSave: () => { count++; return new Promise(resolve => { finish = resolve; }); } } });
  f.change('-time', '09:00');
  const submit = f.find(node => node.type === 'form').props.onSubmit;
  const first = submit({ preventDefault() {} }); const second = submit({ preventDefault() {} });
  f.render(); assert.equal(count, 1); assert.equal(f.button('Saving schedule').props.disabled, true);
  finish(); await Promise.all([first, second]); assert.equal(count, 1);
});
