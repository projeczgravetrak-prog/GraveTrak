import test from 'node:test';
import assert from 'node:assert/strict';
import { staffAgeAtDeath, staffAgeAnalyticsYears, staffDeceasedAgeDistribution } from './staffAgeAnalytics.js';

const now = new Date('2026-10-31T16:30:00Z'); // November 1 in Manila.
const record = (id, age, date = '2026-11-01', sex = 'M', extra = {}) => ({
  id, deceased_age: age, deceased_gender: sex, actual_burial_date: date,
  cemetery: 'old', verification: 'confirmed', ...extra,
});

test('age is measured at death, accounts for birthdays and infants, and falls back to saved historical ages', () => {
  assert.equal(staffAgeAtDeath({ deceased_date_of_birth: '1960-11-02', deceased_date_of_death: '2026-11-01', deceased_age: 99 }, '2026-11-01'), 65);
  assert.equal(staffAgeAtDeath({ deceased_date_of_birth: '1960-11-01', deceased_date_of_death: '2026-11-01' }, '2026-11-01'), 66);
  assert.equal(staffAgeAtDeath({ deceased_date_of_birth: '2026-10-01', deceased_date_of_death: '2026-10-02' }, '2026-11-01'), 0);
  for (const age of [0, 45, 101]) assert.equal(staffAgeAtDeath({ deceased_age: age }), age);
  for (const age of [null, '', -1, 1.5, '45', undefined]) assert.equal(staffAgeAtDeath({ deceased_age: age }), null);
  assert.equal(staffAgeAtDeath({ deceased_date_of_birth: '2026-11-02', deceased_date_of_death: '2026-11-01', deceased_age: 0 }, '2026-11-01'), null);
  assert.equal(staffAgeAtDeath({ deceased_date_of_death: '2026-11-02', deceased_age: 30 }, '2026-11-01'), null);
});

test('decade groups include both boundaries, zero ages, and everyone over 90 without modifying records', () => {
  const records = [0, 9, 10, 19, 20, 29, 89, 90, 105].map((age, index) => record(index, age));
  const before = JSON.stringify(records);
  const data = staffDeceasedAgeDistribution(records, 'old', { year: 2026 }, now);
  assert.deepEqual(data.rows.map(row => row.count), [2, 2, 2, 0, 0, 0, 0, 0, 1, 2]);
  assert.equal(data.total, 9); assert.equal(data.missingAge, 0); assert.equal(data.partial, true);
  assert.equal(JSON.stringify(records), before);
});

test('only unique confirmed burials in the original cemetery count; missing data does not turn into age zero', () => {
  const confirmed = record(1, 35);
  const records = [confirmed, { ...confirmed, id: '1' },
    record(2, 40, '2026-11-01', 'M', { verification: 'reserved' }),
    record(3, 40, '2026-11-01', 'M', { verification: 'pending' }),
    record(4, 50, '2026-11-01', 'F', { cemetery: 'new' }),
    record(5, 60, '2026-11-01', 'F', { cemetery: 'new', burial_cemetery: 'old' }),
    record(6, null), record(7, -5), record(8, 0),
    record(9, 55, null), record(10, 55, '2026-02-30'),
    record(11, 30, '2026-11-02'), record(12, 30, '2025-11-01')];
  const data = staffDeceasedAgeDistribution(records, 'old', { year: 2026 }, now);
  assert.equal(data.total, 3); assert.equal(data.matched, 5); assert.equal(data.missingAge, 2); assert.equal(data.undated, 2);
  assert.equal(data.rows[0].count, 1); assert.equal(data.rows[6].count, 1);
  assert.equal(staffDeceasedAgeDistribution(records, 'new', { year: 2026 }, now).total, 1);
});

test('yearly, quarterly and monthly filters use the actual burial date with the selected sex', () => {
  const records = [record(1, 20, '2026-03-31'), record(2, 20, '2026-04-01'),
    record(3, 40, '2026-06-30', 'F'), record(4, 50, '2026-07-01', 'F'),
    record(5, 60, '2025-04-01'), record(6, 70, '2026-04-30', 'O'), record(7, 80, '2026-04-15', null)];
  const filters = { year: 2026, period: 'quarterly', quarter: 2 };
  const data = staffDeceasedAgeDistribution(records, 'old', filters, now);
  assert.equal(data.total, 4); assert.equal(data.periodLabel, 'Q2 2026'); assert.equal(data.partial, false);
  assert.equal(staffDeceasedAgeDistribution(records, 'old', { ...filters, sex: 'M' }, now).total, 1);
  assert.equal(staffDeceasedAgeDistribution(records, 'old', { ...filters, sex: 'F' }, now).total, 1);
  assert.equal(staffDeceasedAgeDistribution(records, 'old', { ...filters, sex: 'O' }, now).total, 1);
  assert.equal(staffDeceasedAgeDistribution(records, 'old', { ...filters, sex: 'unknown' }, now).total, 1);
  const monthly = staffDeceasedAgeDistribution(records, 'old', { ...filters, period: 'monthly', month: 4 }, now);
  assert.equal(monthly.total, 3); assert.equal(monthly.periodLabel, 'April 2026');
  assert.equal(staffDeceasedAgeDistribution(records, 'old', { year: 2025 }, now).total, 1);
});

test('year options follow valid historical burials and the Manila year boundary', () => {
  const records = [record(1, 50, '2020-01-01'), record(2, 20, '2024-12-31'), record(3, 30, '2027-01-01'),
    record(4, 40, null), record(5, 40, '1900-02-29'), record(6, 40, '2019-01-01', 'M', { cemetery: 'new' })];
  assert.deepEqual(staffAgeAnalyticsYears(records, 'old', now), [2026, 2024, 2020]);
  const newYear = new Date('2026-12-31T16:30:00Z');
  assert.deepEqual(staffAgeAnalyticsYears([], 'old', newYear), [2027]);
  const data = staffDeceasedAgeDistribution([record(1, 0, '2027-01-01')], 'old', { period: 'monthly', month: 1 }, newYear);
  assert.equal(data.total, 1); assert.equal(data.partial, true); assert.equal(data.today, '2027-01-01');
});

test('empty or unknown-age selections keep counts and missing-data notices separate', () => {
  const empty = staffDeceasedAgeDistribution([], 'old', {}, now);
  assert.equal(empty.total, 0); assert.ok(empty.rows.every(row => row.count === 0));
  const unknown = staffDeceasedAgeDistribution([record(1, null)], 'old', {}, now);
  assert.equal(unknown.total, 0); assert.equal(unknown.matched, 1); assert.equal(unknown.missingAge, 1);
});

test('separate sex lines reconcile with age-group totals and retain historical records with no sex', () => {
  const male = record(1, 40);
  const records = [male, { ...male }, record(2, 41), record(3, 40, '2026-11-01', 'F'),
    record(4, 10, '2026-11-01', 'F'), record(5, 95, '2026-11-01', 'O'),
    record(6, null, '2026-11-01', null, { deceased_date_of_birth: '1960-01-01', deceased_date_of_death: '2026-01-01' }),
    record(7, 60, '2026-11-01', 'unrecognized'), record(8, null),
    record(9, 50, '2026-11-01', 'M', { cemetery: 'new' })];
  const data = staffDeceasedAgeDistribution(records, 'old', { year: 2026 }, now);
  assert.deepEqual(data.series.map(line => [line.key, line.total]), [['M', 2], ['F', 2], ['O', 1], ['unknown', 2]]);
  assert.deepEqual(data.rows[4].bySex, { M: 2, F: 1, O: 0, unknown: 0 });
  assert.equal(data.rows[6].bySex.unknown, 2);
  assert.equal(data.total, 7); assert.equal(data.matched, 8); assert.equal(data.missingAge, 1);
  assert.equal(data.series.reduce((sum, line) => sum + line.total, 0), data.total);
  for (const row of data.rows) assert.equal(Object.values(row.bySex).reduce((sum, value) => sum + value, 0), row.count);
  const female = staffDeceasedAgeDistribution(records, 'old', { year: 2026, sex: 'F' }, now);
  assert.deepEqual(female.series, [{ key: 'F', label: 'Female', total: 2 }]);
  assert.equal(female.total, 2); assert.ok(female.rows.every(row => row.bySex.M === 0 && row.bySex.unknown === 0));
});

test('each sex line obeys quarter and month boundaries without including other years', () => {
  const records = [record(1, 20, '2026-03-31'), record(2, 30, '2026-04-01', 'F'),
    record(3, 40, '2026-06-30'), record(4, 50, '2026-07-01', 'O'),
    record(5, 60, '2026-04-15', null), record(6, 70, '2025-04-01')];
  const quarterly = staffDeceasedAgeDistribution(records, 'old', { year: 2026, period: 'quarterly', quarter: 2 }, now);
  assert.deepEqual(quarterly.series.map(line => line.total), [1, 1, 0, 1]);
  const monthly = staffDeceasedAgeDistribution(records, 'old', { year: 2026, period: 'monthly', month: 4 }, now);
  assert.deepEqual(monthly.series.map(line => line.total), [0, 1, 0, 1]);
  assert.equal(monthly.total, 2);
});
