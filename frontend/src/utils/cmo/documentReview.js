import { REQUIRED_DOCUMENTS } from '../../data/burialRequirements.js';

export const DOCUMENT_REVIEW_STATUSES = {
  complete: 'Complete', needs_correction: 'Needs correction', pending_review: 'To review', missing: 'Not uploaded',
};
const knownStatus = value => Object.hasOwn(DOCUMENT_REVIEW_STATUSES, value) ? value : 'pending_review';

export function documentReviewItems(application) {
  const documents = application.documents || [];
  const required = REQUIRED_DOCUMENTS.map(requirement => {
    const document = documents.find(item => item.document_type === requirement.key);
    return { key: requirement.key, title: document?.document_type_display || requirement.label, document,
      status: document ? knownStatus(document.verification_status) : 'missing', required: true };
  });
  return [...required, ...documents.filter(doc => !REQUIRED_DOCUMENTS.some(item => item.key === doc.document_type))
    .map(doc => ({ key: `extra-${doc.id}`, title: doc.document_type_display || doc.file_name || 'Additional document', document: doc, status: knownStatus(doc.verification_status), required: false }))];
}

export function documentReviewSummary(application, items = documentReviewItems(application)) {
  const required = items.filter(item => item.required), saved = application.document_completeness;
  const count = status => required.filter(item => item.status === status).length;
  const complete = saved?.complete_count ?? count('complete');
  const total = saved?.required_count ?? required.length;
  const pending = saved?.pending_review_count ?? count('pending_review');
  const corrections = saved?.needs_correction_count ?? count('needs_correction');
  const missing = saved?.missing_document_types?.length ?? count('missing');
  const ready = saved?.ready_for_further_processing ?? (total > 0 && complete === total);
  return { complete, total, pending, corrections, missing, ready,
    canFinalize: ready || (corrections > 0 && pending === 0),
    label: ready ? 'Ready for scheduling' : corrections > 0 ? 'Corrections needed' : missing > 0 ? 'Missing requirements' : 'Review in progress' };
}

export function formatReviewDate(value, includeTime = false) {
  if (!value) return 'Not recorded';
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+08:00` : value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString('en-PH', {
    timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export function reviewAge(application) {
  const birth = application.deceased_date_of_birth, death = application.deceased_date_of_death;
  if (/^\d{4}-\d{2}-\d{2}$/.test(birth || '') && /^\d{4}-\d{2}-\d{2}$/.test(death || '') && birth <= death) {
    return Number(death.slice(0, 4)) - Number(birth.slice(0, 4)) - (death.slice(5) < birth.slice(5) ? 1 : 0);
  }
  return application.deceased_age ?? 'Not recorded';
}
