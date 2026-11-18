import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsCemetery, buildMayorTrends, formatApprovalHours, manilaDay, mayorMonthlyReport } from './mayorAnalytics.js';

const now = new Date('2026-01-15T04:00:00Z');
const app = (id, cemetery, submitted_at, approved_at = null) => ({ id, cemetery_code: cemetery, submitted_at, approved_at, status: approved_at ? 'approved' : 'pending_review' });
test('rolling months cross year boundaries, use Manila dates, and mark only the latest month incomplete', () => {
  const result = buildMayorTrends({ now, months: 2, applications: [app(1, 'old', '2025-12-31T17:00:00Z', '2026-01-01T02:00:00Z')] });
  assert.deepEqual(result.rows.map(row => row.key), ['2025-12', '2026-01']);
  assert.deepEqual(result.rows.map(row => row.partial), [false, true]);
  assert.equal(result.rows[0].received, 0); assert.equal(result.rows[1].received, 1);
  assert.equal(manilaDay('2025-12-31T17:00:00Z'), '2026-01-01');
});
test('applications are counted once and unassigned records belong to neither cemetery', () => {
  const applications = [app(1, 'old', '2026-01-02'), app(2, 'new', '2026-01-02'), app(3, null, '2026-01-02'), app(3, null, '2026-01-02')];
  const totals = ['all', 'old', 'new', 'unassigned'].map(scope => buildMayorTrends({ applications, scope, now }).totals.received);
  assert.deepEqual(totals, [3, 1, 1, 1]);
  assert.equal(buildMayorTrends({ applications, now }).rows.at(-1).unassignedReceived, 1);
  assert.equal(analyticsCemetery({ cemetery_code: 'new', location: 'Old Cemetery stale text' }), 'new');
  assert.equal(analyticsCemetery({ id: 'Section A-new-F2-C1' }), 'new');
});
test('only confirmed valid actual burial dates count; original burial cemetery wins over current location', () => {
  const confirmed = { id: 1, verification: 'confirmed', actual_burial_date: '2026-01-03', burial_cemetery: 'old', cemetery: 'new' };
  const burials = [confirmed, confirmed, { ...confirmed, id: 2, verification: 'reserved' }, { ...confirmed, id: 3, actual_burial_date: null },
    { ...confirmed, id: 4, actual_burial_date: '2026-02-31' }, { ...confirmed, id: 5, actual_burial_date: '2026-01-30' }];
  const result = buildMayorTrends({ burials, now, scope: 'old' });
  assert.equal(result.totals.burials, 1); assert.equal(result.undatedBurials, 2);
  assert.equal(buildMayorTrends({ burials, now, scope: 'new' }).totals.burials, 0);
});
test('received and approved events use independent months and include completed applications', () => {
  const applications = [{ ...app(1, 'old', '2025-12-01T08:00:00Z', '2026-01-02T08:00:00Z'), status: 'completed' }];
  const result = buildMayorTrends({ applications, now, months: 2 });
  assert.deepEqual(result.rows.map(row => [row.received, row.approved]), [[1, 0], [0, 1]]);
  assert.equal(result.rows[1].approvalHours, 32 * 24);
});
test('missing or invalid timing is excluded, while genuine zero elapsed time remains valid', () => {
  const applications = [app(1, 'old', null, '2026-01-02T08:00:00Z'), app(2, 'old', '2026-01-03', '2026-01-02'), app(3, 'old', '2026-01-02T08:00:00Z', '2026-01-02T08:00:00Z')];
  const result = buildMayorTrends({ applications, now, months: 2 });
  assert.equal(result.rows[0].approvalHours, null); assert.equal(result.rows[1].approvalHours, 0);
  assert.equal(result.totals.missingTiming, 2); assert.equal(result.totals.timingCount, 1);
  assert.equal(formatApprovalHours(null), 'No data'); assert.equal(formatApprovalHours(0), '0 min');
});
test('aggregate approval duration weights individual approvals rather than equally weighting monthly averages', () => {
  const applications = [app(1, 'old', '2025-12-01T00:00:00Z', '2025-12-01T01:00:00Z'), app(2, 'old', '2025-12-01T00:00:00Z', '2025-12-01T01:00:00Z'), app(3, 'old', '2026-01-01T00:00:00Z', '2026-01-01T10:00:00Z')];
  assert.equal(buildMayorTrends({ applications, now }).totals.approvalHours, 4);
});
test('monthly report uses the same confirmed-burial counts and explicitly avoids partial-month percentage claims', () => {
  const report = mayorMonthlyReport({ now, scope: 'old', applications: [app(1, 'old', '2026-01-02', '2026-01-03')],
    burials: [{ id: 1, verification: 'reserved', actual_burial_date: '2026-01-03', cemetery: 'old' }],
    capacity: [{ cemetery: 'old', total: 10, available: 3, confirmed: 2, reserved: 1, unverified: 2, maintenance: 2 }] });
  assert.match(report.content, /Jan 2026: 0 confirmed burials/);
  assert.match(report.content, /Received: 1\nApproved: 1/);
  assert.match(report.content, /No percentage comparison/);
  assert.match(report.content, /3 available; 2 confirmed occupied; 1 assigned — awaiting burial; 2 unverified; 2 maintenance/);
  assert.ok(!report.content.includes('100%'));
});
