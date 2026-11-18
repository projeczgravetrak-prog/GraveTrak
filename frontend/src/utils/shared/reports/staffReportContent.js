export const STAFF_REPORT_METRICS = [
  ['burials', 'Completed burials', 'Selected period'],
  ['missing_age_burials', 'Burials with missing age', 'Selected period'],
  ['missing_sex_burials', 'Burials with missing sex', 'Selected period'],
  ['total_niches', 'Total niche slots', 'Current inventory'],
  ['available_niches', 'Available niche slots', 'Current inventory'],
  ['occupied_niches', 'Occupied niche records', 'Current inventory'],
  ['confirmed_occupied_niches', 'Confirmed occupied niches', 'Current inventory'],
  ['awaiting_burial_niches', 'Assigned niches awaiting burial', 'Current inventory'],
  ['pending_verification', 'Occupancies pending verification', 'Current follow-up'],
  ['pending_verification_niches', 'Occupied niches pending verification', 'Current follow-up'],
  ['niches_under_maintenance', 'Niches under maintenance', 'Current follow-up'],
  ['maintenance_records', 'Maintenance records', 'Current follow-up'],
  ['records_for_review', 'Records for review', 'Current follow-up'],
  ['confirmed_without_burial_date', 'Confirmed burials with no actual date', 'Current follow-up'],
];
const column = (key, title, width = 25, type = 'text') => ({ key, title, width, type });
const counts = (...items) => items.map(([key, title]) => column(key, title, 19, 'number'));
export const cemeteryLabel = value => ({ old: 'Old Cemetery', new: 'New Cemetery' }[value] || 'Not recorded');
export const sexLabel = value => ({ M: 'Male', F: 'Female', O: 'Other' }[value] || 'Not recorded');
export function staffReportValue(row, col) {
  const value = row[col.key];
  if (col.key === 'cemetery') return cemeteryLabel(value);
  if (col.key === 'sex') return sexLabel(value);
  return value ?? (col.key === 'age' ? 'Not recorded' : '—');
}

export function staffReportCategories(data) {
  const modern = data.schema_version >= 2, completed = data.burials_basis === 'actual_completion';
  const categories = [
    { key: 'burials', title: completed ? 'Completed burials' : 'Burial register (previous report)', sheet: completed ? 'Completed Burials' : 'Burial Register',
      note: completed ? 'Confirmed completed burials by actual burial date in the selected period. Pending assignments and scheduled dates are excluded.' : 'Previous report: scheduled burial dates do not confirm completion.',
      columns: [column('reference', 'Reference', 24), column('deceased', 'Deceased', 38), column('date', completed ? 'Actual Burial Date' : 'Scheduled Burial Date', 21, 'date'),
        ...(modern ? [column('cemetery', 'Cemetery', 20), column('location', 'Burial location', 42), column('age', 'Age at death', 18, 'number'), column('sex', 'Sex', 19)] : []),
        column('status', 'Status', 23), column('funeral_home', 'Funeral home', 30)], rows: data.burials || [] },
    { key: 'sections', title: 'Niche inventory', sheet: 'Slot Inventory',
      note: 'Current niche inventory at generation time. Occupied is the recorded inventory status; confirmed occupied and pending verification explain its verification. Ground layouts are excluded from niche capacity.',
      columns: [column('cemetery', 'Cemetery', 20), column('section', 'Section', 25), ...counts(['total', 'Total'], ['available', 'Available'], ['occupied', 'Occupied']),
        ...(modern ? counts(['confirmed_occupied', 'Confirmed occupied'], ['pending_verification', 'Pending verification']) : []),
        ...counts(['reserved', 'Assigned — Awaiting Burial'], ['maintenance', 'Maintenance'], ['other', 'Other'])], rows: data.sections || [] },
  ];
  if (modern) categories.push({ key: 'verification', title: 'Pending verification', sheet: 'Pending Verification',
    note: 'Current occupied or held locations needing occupancy verification. These are not counted as completed burials for the selected period.',
    columns: [column('reference', 'Reference', 26), column('kind', 'Type', 20), column('cemetery', 'Cemetery', 20), column('section', 'Section'), column('position', 'Position', 36), column('occupant', 'Recorded occupant', 36), column('reason', 'Follow-up', 48)], rows: data.verification || [] });
  categories.push(
    { key: 'maintenance', title: 'Maintenance follow-up', sheet: 'Maintenance', note: 'Current maintenance follow-up, not repair history for the selected period. Type identifies niche, ground grave, or ground layout records.',
      columns: [column('reference', 'Reference', 26), column('kind', 'Type', 20), column('cemetery', 'Cemetery', 20), column('section', 'Section'), column('position', 'Position', 36), column('notes', 'Maintenance notes', 52)], rows: data.maintenance || [] },
    { key: 'checks', title: 'Record checks', sheet: 'Record Checks', note: 'Current records with missing or inconsistent details, including sex and actual burial dates. Check the source record before correcting.',
      columns: [column('reference', 'Reference', 26), ...(modern ? [column('kind', 'Type', 20)] : []), column('cemetery', 'Cemetery', 20), column('section', 'Section'), column('position', 'Position', 36), column('occupant', 'Recorded occupant', 36), column('reason', 'Review reason', 55)], rows: data.checks || [] },
  );
  if (modern) categories.push({ key: 'age_sex', title: 'Age / sex analytics', sheet: 'Age and Sex',
    note: 'Age at death of completed burials in the selected period. Unknown ages are excluded from age groups and reported separately. Sex is taken from saved application or verified historical details.',
    columns: [column('age_group', 'Age at death (years)', 25), ...counts(['M', 'Male'], ['F', 'Female'], ['O', 'Other'], ['unknown', 'Sex not recorded'], ['total', 'Total with known age'])], rows: data.age_sex?.rows || [] });
  return categories;
}
