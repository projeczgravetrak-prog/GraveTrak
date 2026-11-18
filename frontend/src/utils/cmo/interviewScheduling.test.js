import test from 'node:test';
import assert from 'node:assert/strict';
import { initialInterviewDraft, interviewDateWindow, interviewDateLabel, interviewTimeLabel, interviewDraftError } from './interviewScheduling.js';

const now = new Date('2026-11-13T01:00:00Z'); // 9 AM in Manila.
const draft = { date: '2026-11-14', time: '09:00', location: "Mayor's Office", notes: '', duration_minutes: 5 };

test('the interview date window follows Manila across UTC day and year boundaries', () => {
  assert.deepEqual(interviewDateWindow(new Date('2026-12-31T16:30:00Z')), { today: '2027-01-01', tomorrow: '2027-01-02', maximum: '2027-01-08' });
  assert.deepEqual(interviewDateWindow(now), { today: '2026-11-13', tomorrow: '2026-11-14', maximum: '2026-11-20' });
});

test('new bookings have clear defaults and rescheduling retains the saved appointment details', () => {
  const initial = initialInterviewDraft({}, now);
  assert.equal(initial.date, '2026-11-14'); assert.equal(initial.time, ''); assert.equal(initial.duration_minutes, 5);
  const existing = initialInterviewDraft({ interview_info: { id: 1, status: 'scheduled', scheduled_date: '2026-11-17', scheduled_time: '14:35:00', location: 'CMO Room 2', notes: '' } }, now);
  assert.equal(existing.date, '2026-11-17'); assert.equal(existing.time, '14:35');
  assert.equal(existing.location, 'CMO Room 2'); assert.equal(existing.notes, '');
  const cancelled = initialInterviewDraft({ interview_info: { id: 1, status: 'cancelled', scheduled_date: '2026-10-01', scheduled_time: '08:00' } }, now);
  assert.equal(cancelled.date, '2026-11-14'); assert.equal(cancelled.time, '');
});

test('invalid dates, lunch breaks, past times, incorrect intervals and blank locations cannot be submitted', () => {
  for (const invalid of [
    { date: '' }, { date: '2026-02-30' }, { date: '2026-11-12' }, { date: '2026-11-21' },
    { time: '' }, { time: '07:55' }, { time: '17:00' }, { time: '08:03' }, { time: '08:60' },
    { time: '12:00' }, { time: '12:55' }, { date: '2026-11-13', time: '08:55' }, { location: '  ' },
  ]) assert.notEqual(interviewDraftError({ ...draft, ...invalid }, now), '', JSON.stringify(invalid));
  for (const time of ['08:00', '11:55', '13:00', '16:55']) assert.equal(interviewDraftError({ ...draft, time }, now), '');
});

test('appointment summary uses readable times and dates without changing source values', () => {
  assert.equal(interviewTimeLabel('08:05'), '8:05 AM'); assert.equal(interviewTimeLabel('13:00'), '1:00 PM');
  assert.equal(interviewTimeLabel('16:55:00'), '4:55 PM'); assert.equal(interviewTimeLabel(''), 'Choose a time');
  assert.match(interviewDateLabel('2026-11-14'), /Nov 14, 2026/);
  assert.equal(interviewDateLabel(''), 'Choose a date');
});
