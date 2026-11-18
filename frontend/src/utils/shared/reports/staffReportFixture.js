export function staffReportFixture() {
  const rows = Array.from({ length: 10 }, (_, index) => ({ age_group: index === 9 ? '90+' : `${index * 10}–${index * 10 + 9}`, M: index === 0 ? 1 : 0, F: index === 9 ? 1 : 0, O: 0, unknown: 0, total: index === 0 || index === 9 ? 1 : 0 }));
  return { scope: 'cemetery', period: 'custom', from: '2026-01-01', to: '2026-01-31', staff_operations: {
    schema_version: 2, generated_at: '2026-02-01T00:00:00Z', burials_basis: 'actual_completion',
    summary: { burials: 3, total_niches: 7, available_niches: 1, occupied_niches: 4, confirmed_occupied_niches: 3,
      awaiting_burial_niches: 1, pending_verification: 1, pending_verification_niches: 1,
      maintenance_records: 2, niches_under_maintenance: 1, records_for_review: 2,
      confirmed_without_burial_date: 1, missing_age_burials: 1, missing_sex_burials: 1 },
    burials: [
      { reference: 'B-1', deceased: '=Literal infant fixture', date: '2026-01-02', cemetery: 'old', location: 'Section A', age: 0, sex: 'M', status: 'Burial Confirmed', funeral_home: 'Home' },
      { reference: 'B-2', deceased: 'Elder fixture', date: '2026-01-03', cemetery: 'new', location: 'Section B', age: 95, sex: 'F', status: 'Burial Confirmed', funeral_home: 'Home' },
      { reference: 'B-3', deceased: 'Missing details fixture', date: '2026-01-04', cemetery: 'unknown', location: 'Not recorded', age: null, sex: 'unknown', status: 'Burial Confirmed', funeral_home: 'Not recorded' },
    ],
    sections: [{ cemetery: 'old', section: 'Section A', total: 7, available: 1, occupied: 4, confirmed_occupied: 3, pending_verification: 1, reserved: 1, maintenance: 1, other: 0 }],
    verification: [{ reference: 'PENDING-1', kind: 'Niche', cemetery: 'old', section: 'Section A', position: 'Floor 1', occupant: 'Pending fixture', reason: 'Verify the burial register.' }],
    maintenance: [
      { reference: 'REPAIR-1', kind: 'Niche', cemetery: 'old', section: 'Section A', position: 'Floor 1', notes: 'Repair door.' },
      { reference: 'REPAIR-2', kind: 'Ground layout', cemetery: 'new', section: 'Section B', position: 'Row 1', notes: 'Inspect layout.' },
    ],
    checks: [{ reference: 'CHECK-1', kind: 'Niche', cemetery: 'old', section: 'Section A', position: 'Floor 1', occupant: 'Undated fixture', reason: 'Missing actual burial date.' },
      { reference: 'CHECK-2', kind: 'Niche', cemetery: 'old', section: 'Section A', position: 'Floor 1', occupant: 'Missing details fixture', reason: 'Sex needs verification.' }],
    age_sex: { rows, total: 3, known_age: 2, missing_age: 1, missing_sex: 1,
      by_sex: [{ key: 'M', label: 'Male', count: 1 }, { key: 'F', label: 'Female', count: 1 }, { key: 'O', label: 'Other', count: 0 }, { key: 'unknown', label: 'Not recorded', count: 1 }] },
  } };
}
