import { getElapsedMilliseconds } from './applicationTiming.js';

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const monthFormat = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', year: 'numeric' });
export const MAYOR_SCOPES = { all: 'All cemeteries', old: 'Old Cemetery', new: 'New Cemetery', unassigned: 'Unassigned applications' };
const validDay = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
};
export function manilaDay(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return validDay(value);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(dayFormat.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function analyticsCemetery(record) {
  if (!record) return null;
  const codes = [record.cemetery_map, record.cemetery_code, record.cemetery?.code, record.cemeteryMap,
    record.assigned_plot_info?.cemetery_code, record.assigned_plot?.cemetery_code, record.plot?.cemetery_code];
  for (const code of codes) if (code === 'old' || code === 'new') return code;
  for (const text of [record.cemetery_name, record.cemetery?.name, record.assigned_plot_info?.cemetery_name, record.burial_location, record.location]) {
    const match = String(text || '').match(/\b(old|new)\b/i);
    if (match) return match[1].toLowerCase();
  }
  const id = String(record.plot_id || record.grave_id || record.assigned_plot_info?.plot_id || record.id || '');
  if (/^(new|ncp|nwc)[-_]/i.test(id) || /-new(?:-|$)/i.test(id)) return 'new';
  if (/^(old|ocp|owc)[-_]/i.test(id) || /-old(?:-|$)/i.test(id)) return 'old';
  return null;
}
const unique = (rows, key) => {
  const seen = new Set();
  return rows.filter(row => {
    const id = key(row);
    if (id == null || id === '') return true;
    if (seen.has(String(id))) return false;
    seen.add(String(id)); return true;
  });
};
const inScope = (cemetery, scope) => scope === 'all' || (cemetery || 'unassigned') === scope;

// Every event is grouped by its own date, not the application's current status.
// Windows cross year boundaries; months with no valid timing remain null.
export function buildMayorTrends({ applications = [], burials = [], scope = 'all', months = 12, now = new Date() } = {}) {
  const today = manilaDay(now), current = today.slice(0, 7);
  const count = Math.max(1, Math.min(24, Number(months) || 12));
  const [year, month] = current.split('-').map(Number);
  const rows = Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - count + index, 1));
    const key = date.toISOString().slice(0, 7);
    return { key, label: monthFormat.format(date), partial: key === current, burials: 0, oldBurials: 0, newBurials: 0,
      received: 0, approved: 0, unassignedReceived: 0, timingCount: 0, timingTotalMs: 0, missingTiming: 0, approvalHours: null };
  });
  const byMonth = new Map(rows.map(row => [row.key, row]));
  const bucket = day => day && day <= today ? byMonth.get(day.slice(0, 7)) : null;
  let undatedBurials = 0, unassignedTotal = 0;
  for (const app of unique(applications, row => row.id ?? row.application_id)) {
    const cemetery = analyticsCemetery(app);
    if (!cemetery) unassignedTotal++;
    if (!inScope(cemetery, scope)) continue;
    const submission = manilaDay(app.submitted_at || app.created_at);
    const received = bucket(submission);
    if (received) { received.received++; if (!cemetery) received.unassignedReceived++; }
    const approval = manilaDay(app.approved_at);
    const approved = bucket(approval);
    if (approved) {
      approved.approved++;
      const elapsed = getElapsedMilliseconds(app.submitted_at || app.created_at, app.approved_at);
      if (elapsed === null) approved.missingTiming++;
      else { approved.timingCount++; approved.timingTotalMs += elapsed; }
    }
  }
  for (const record of unique(burials, row => row.id)) {
    const cemetery = record.burial_cemetery || record.cemetery || null;
    if (record.verification !== 'confirmed' || !inScope(cemetery, scope)) continue;
    const date = validDay(record.actual_burial_date);
    if (!date) { undatedBurials++; continue; }
    const row = bucket(date);
    if (row) { row.burials++; if (cemetery === 'old') row.oldBurials++; if (cemetery === 'new') row.newBurials++; }
  }
  rows.forEach(row => { row.approvalHours = row.timingCount ? row.timingTotalMs / row.timingCount / 3600000 : null; });
  const sum = key => rows.reduce((total, row) => total + row[key], 0);
  const timingCount = sum('timingCount');
  return { rows, scope, today, undatedBurials, unassignedTotal,
    totals: { received: sum('received'), approved: sum('approved'), burials: sum('burials'), timingCount,
      missingTiming: sum('missingTiming'), approvalHours: timingCount ? sum('timingTotalMs') / timingCount / 3600000 : null } };
}

export function formatApprovalHours(value) {
  if (value == null) return 'No data';
  if (value === 0) return '0 min';
  if (value < 1) return `${Number((value * 60).toFixed(1))} min`;
  if (value < 24) return `${Number(value.toFixed(1))} hr`;
  return `${Number((value / 24).toFixed(1))} days`;
}

export function mayorMonthlyReport({ applications, burials, capacity, scope = 'all', now = new Date() }) {
  const trend = buildMayorTrends({ applications, burials, scope, months: 2, now });
  const [previous, current] = trend.rows;
  const inventories = capacity.filter(row => scope === 'all' || scope === 'unassigned' || row.cemetery === scope);
  return {
    analyticsScope: scope,
    title: `Analytics Report — ${current.label} — ${MAYOR_SCOPES[scope]}`,
    content: `GRAVETRAK MONTHLY ANALYTICS REPORT
Scope: ${MAYOR_SCOPES[scope]}
As of: ${trend.today} (Asia/Manila)

CONFIRMED BURIAL ACTIVITY
${current.label}: ${current.burials} confirmed burials — month to date, incomplete
${previous.label}: ${previous.burials} confirmed burials — complete month
Counts use verified actual burial dates. Assignment, approval and scheduled burial dates are excluded.
Confirmed records without a valid burial date: ${trend.undatedBurials} (excluded from dated trends).
No percentage comparison is made between an incomplete and a complete month.

APPLICATION ACTIVITY — ${current.label} (INCOMPLETE)
Received: ${current.received}
Approved: ${current.approved}
Average submission-to-approval time: ${formatApprovalHours(current.approvalHours)}
Valid timed approvals: ${current.timingCount}; missing or invalid timing: ${current.missingTiming}
Applications without an assigned cemetery are counted only in All cemeteries or Unassigned applications.

CURRENT CAPACITY SNAPSHOT (NOT DATE-FILTERED)
${inventories.map(row => `${MAYOR_SCOPES[row.cemetery]}: ${row.total} inventory records; ${row.available} available; ${row.confirmed} confirmed occupied; ${row.reserved} assigned — awaiting burial; ${row.unverified} unverified; ${row.maintenance} maintenance`).join('\n')}

Generated from saved application milestones, burial confirmations and current inventory.`,
  };
}
