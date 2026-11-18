import { manilaDay } from '../shared/analytics/mayorAnalytics.js';

export const STAFF_AGE_GROUPS = Array.from({ length: 10 }, (_, index) => ({
  key: String(index * 10), label: index === 9 ? '90+' : `${index * 10}\u2013${index * 10 + 9}`,
}));
export const STAFF_SEX_FILTERS = { all: 'All sexes', M: 'Male', F: 'Female', O: 'Other', unknown: 'Not recorded' };
export const STAFF_ANALYTICS_MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, index, 1))));

const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? manilaDay(value) : null;
const cemeteryOf = record => record.burial_cemetery || record.cemetery;
const sexOf = record => ['M', 'F', 'O'].includes(record.deceased_gender) ? record.deceased_gender : 'unknown';
const sexKeys = ['M', 'F', 'O', 'unknown'];

function confirmedRecords(records, cemetery) {
  const seen = new Set();
  return records.filter(record => {
    if (record.verification !== 'confirmed' || cemeteryOf(record) !== cemetery) return false;
    const key = record.id ?? record.application;
    if (key != null) {
      if (seen.has(String(key))) return false;
      seen.add(String(key));
    }
    return true;
  });
}

export function staffAgeAtDeath(record, today = manilaDay(new Date())) {
  const birth = validDate(record.deceased_date_of_birth), death = validDate(record.deceased_date_of_death);
  if (death && death > today) return null;
  if (birth && death) {
    if (birth > death) return null;
    return Number(death.slice(0, 4)) - Number(birth.slice(0, 4)) - (death.slice(5) < birth.slice(5) ? 1 : 0);
  }
  // Historical applications may have a recorded age without a birth date.
  const age = record.deceased_age;
  return Number.isInteger(age) && age >= 0 ? age : null;
}

export function staffAgeAnalyticsYears(records, cemetery, now = new Date()) {
  const today = manilaDay(now), years = new Set([Number(today.slice(0, 4))]);
  for (const record of confirmedRecords(records, cemetery)) {
    const day = validDate(record.actual_burial_date);
    if (day && day <= today) years.add(Number(day.slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}

export function staffDeceasedAgeDistribution(records, cemetery, filters = {}, now = new Date()) {
  const today = manilaDay(now);
  const year = Number(filters.year) || Number(today.slice(0, 4));
  const period = ['yearly', 'quarterly', 'monthly'].includes(filters.period) ? filters.period : 'yearly';
  const month = Math.max(1, Math.min(12, Number(filters.month) || 1));
  const quarter = Math.max(1, Math.min(4, Number(filters.quarter) || 1));
  const sex = Object.hasOwn(STAFF_SEX_FILTERS, filters.sex) ? filters.sex : 'all';
  const rows = STAFF_AGE_GROUPS.map(group => ({ ...group, count: 0, bySex: Object.fromEntries(sexKeys.map(key => [key, 0])) }));
  let matched = 0, missingAge = 0, undated = 0;
  for (const record of confirmedRecords(records, cemetery)) {
    if (sex !== 'all' && sexOf(record) !== sex) continue;
    const day = validDate(record.actual_burial_date);
    if (!day) { undated++; continue; }
    if (day > today || Number(day.slice(0, 4)) !== year) continue;
    const recordMonth = Number(day.slice(5, 7));
    if (period === 'monthly' && recordMonth !== month) continue;
    if (period === 'quarterly' && Math.ceil(recordMonth / 3) !== quarter) continue;
    matched++;
    const age = staffAgeAtDeath(record, today);
    if (age === null) { missingAge++; continue; }
    const row = rows[Math.min(9, Math.floor(age / 10))];
    row.count++;
    row.bySex[sexOf(record)]++;
  }
  const total = matched - missingAge;
  const periodLabel = period === 'monthly' ? `${STAFF_ANALYTICS_MONTHS[month - 1]} ${year}` : period === 'quarterly' ? `Q${quarter} ${year}` : String(year);
  const currentMonth = Number(today.slice(5, 7));
  const partial = year === Number(today.slice(0, 4)) && (period === 'yearly' || (period === 'monthly' ? month === currentMonth : quarter === Math.ceil(currentMonth / 3)));
  const series = sexKeys.filter(key => sex === 'all' || sex === key)
    .map(key => ({ key, label: STAFF_SEX_FILTERS[key], total: rows.reduce((sum, row) => sum + row.bySex[key], 0) }));
  return { rows, series, total, matched, missingAge, undated, periodLabel, partial, today };
}
