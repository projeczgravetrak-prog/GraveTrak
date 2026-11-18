export const officeAuditLabels = { mayor: "Mayor's Office", planning: 'CPDO', staff: 'Cemetery Office' };

// A role/account switch or an incorrect cached response must never briefly
// show another office's activity. The backend independently enforces the scope.
export function ownOfficeAuditPage(data, office) {
  if (!officeAuditLabels[office] || data?.office !== office || !Array.isArray(data.results)
      || data.results.some(row => row.office !== office)) {
    throw new Error('The audit response does not match your office. Please reload.');
  }
  return data;
}
