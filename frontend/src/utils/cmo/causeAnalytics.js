import { manilaDay } from '../shared/analytics/mayorAnalytics.js';

export const CAUSE_COLORS = ['#1687c9', '#8963b4', '#159578'];
export const CAUSE_SEX_COLORS = { M: '#1687c9', F: '#8963b4', O: '#159578', unknown: '#78879c' };
export const initialCauseFilters = (now = new Date()) => {
  const today = manilaDay(now);
  return { start_date: `${today.slice(0, 4)}-01-01`, end_date: today, cause: '', age_group: 'all', sex: 'all' };
};

export function causeYearRange(year, asOf) {
  return { start_date: `${year}-01-01`, end_date: Number(year) === Number(asOf.slice(0, 4)) ? asOf : `${year}-12-31` };
}

export function causeTenYearRange(asOf) {
  const year = Number(asOf.slice(0, 4)) - 10;
  if (year < 1) return { start_date: '0001-01-01', end_date: asOf };
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDay = asOf.slice(4) === '-02-29' && !leap ? '-02-28' : asOf.slice(4);
  return { start_date: `${String(year).padStart(4, '0')}${monthDay}`, end_date: asOf };
}

export function validateCausePeriod(filters, asOf) {
  const start = manilaDay(filters.start_date), end = manilaDay(filters.end_date);
  if (!start || !end) return 'Choose valid start and end dates.';
  if (start > end) return 'Start date must be on or before end date.';
  if (end > asOf) return 'Choose a period ending today or earlier.';
  if (start < causeTenYearRange(end).start_date) return 'Choose a period of up to 10 years.';
  return '';
}

export function causeTrendData(trend, interval = 'monthly') {
  const series = trend.series.map((item, index) => ({ key: `cause${index}`, label: item.label, color: CAUSE_COLORS[index] }));
  let rows = trend.rows.map(row => ({ ...row, ...Object.fromEntries(trend.series.map((item, index) => [`cause${index}`, row.values[item.key]])) }));
  if (interval === 'yearly') {
    const years = new Map();
    for (const row of rows) {
      const year = row.key.slice(0, 4);
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(row);
    }
    rows = [...years].map(([year, months]) => ({
      key: year, label: year,
      partial: months.length !== 12 || months[0].key.slice(5) !== '01' || months.at(-1).key.slice(5) !== '12' || months.some(row => row.partial),
      total: months.reduce((sum, row) => sum + row.total, 0),
      ...Object.fromEntries(series.map(item => [item.key, months.reduce((sum, row) => sum + row[item.key], 0)])),
    }));
  }
  return { series, rows };
}

export const causePeriodLabel = filters => {
  const format = new Intl.DateTimeFormat('en', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  return `${format.format(new Date(`${filters.start_date}T00:00:00Z`))} – ${format.format(new Date(`${filters.end_date}T00:00:00Z`))}`;
};
