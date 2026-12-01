const assignedStatuses = new Set(['slot_assigned', 'fully_approved']);
const locationStatuses = new Set(['slot_assigned', 'fully_approved', 'approved', 'scheduled', 'completed']);
const transferStatuses = new Set(['slot_assigned', 'scheduled', 'completed']);
const closedStatuses = new Set(['completed', 'rejected', 'cancelled']);

export function burialTrackingState(application) {
  const rawStatus = String(application.status || 'pending').trim().toLowerCase();
  const plot = application.assigned_plot_info;
  const plotId = plot?.plot_id || plot?.legacy_plot_id || plot?.plot_number || plot?.id;
  const savedLocation = String(application.burial_location || '').trim();
  const assignmentLocation = locationStatuses.has(rawStatus)
    ? savedLocation || (plotId ? `Grave Plot ${plotId}` : '')
    : '';

  return {
    rawStatus,
    assignmentLocation,
    isAssigned: assignedStatuses.has(rawStatus) || Boolean(assignmentLocation),
    isBurialCompleted: rawStatus === 'completed',
    isClosed: closedStatuses.has(rawStatus),
    canRequestTransfer: Boolean(assignmentLocation) && transferStatuses.has(rawStatus),
  };
}

export function burialTrackingStep(item) {
  if (item.isBurialCompleted) return 5;
  if (item.isAssigned) return 4;
  if (['approved', 'for_interview', 'scheduled'].includes(item.rawStatus)) return 3;
  if (['pending_review', 'review', 'action_required', 'documents_complete'].includes(item.rawStatus)) return 2;
  return 1;
}

export function burialTrackingTimeline(item) {
  const { rawStatus, isAssigned, isBurialCompleted, interviewCompleted } = item;
  const documentsVerified = ['documents_complete', 'approved', 'for_interview', 'scheduled'].includes(rawStatus)
    || isAssigned || isBurialCompleted;
  const needsCorrection = rawStatus === 'action_required';
  const hasInterview = rawStatus === 'for_interview' || Boolean(interviewCompleted);
  const submitted = { label: 'Application Submitted', reached: true, detail: 'Received successfully' };
  if (rawStatus === 'rejected' || rawStatus === 'cancelled') {
    return [
      submitted,
      { label: 'Application Closed', reached: true, attention: true,
        detail: rawStatus === 'rejected' ? 'Application rejected' : 'Application cancelled' },
    ];
  }
  return [
    submitted,
    { label: 'Document Review', reached: documentsVerified || needsCorrection, attention: needsCorrection,
      detail: needsCorrection ? 'Corrections requested' : documentsVerified ? 'Documents verified' : 'Awaiting review' },
    { label: 'Interview', reached: hasInterview,
      detail: interviewCompleted ? 'Interview completed' : hasInterview ? 'Interview scheduled' : 'Pending' },
    { label: 'Burial Space Assignment', reached: isAssigned,
      detail: isAssigned ? 'Burial space assigned' : 'Awaiting assignment' },
    { label: 'Burial Confirmation', reached: isBurialCompleted,
      detail: isBurialCompleted ? 'Confirmed by Cemetery Staff' : 'Awaiting burial confirmation' },
  ];
}
