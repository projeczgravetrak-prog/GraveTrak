export const submissionTab = (report, role) => role === 'staff' && report.is_archived ? 'archived' : report.status;
export const SUBMISSION_TABS = { pending: 'Pending', acknowledged: 'Acknowledged', archived: 'Archived' };
