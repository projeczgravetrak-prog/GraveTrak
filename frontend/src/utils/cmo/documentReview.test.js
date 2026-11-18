import test from 'node:test';
import assert from 'node:assert/strict';
import { documentReviewItems, documentReviewSummary, formatReviewDate, reviewAge } from './documentReview.js';
import { REQUIRED_DOCUMENTS } from '../../data/burialRequirements.js';

test('the checklist includes every requirement, missing files and additional documents without inventing uploads', () => {
  const application = { documents: [{ id: 1, document_type: 'death_certificate', document_type_display: 'Death certificate', verification_status: 'complete' },
    { id: 2, document_type: 'other', document_type_display: 'Other supporting document', verification_status: 'pending_review' }] };
  const items = documentReviewItems(application);
  assert.equal(items.length, REQUIRED_DOCUMENTS.length + 1);
  assert.equal(items.find(item => item.key === 'death_certificate').status, 'complete');
  assert.equal(items.filter(item => item.status === 'missing').length, REQUIRED_DOCUMENTS.length - 1);
  assert.equal(items.at(-1).required, false);
  const summary = documentReviewSummary(application, items);
  assert.equal(summary.total, 6); assert.equal(summary.complete, 1); assert.equal(summary.pending, 0);
  assert.equal(summary.missing, 5); assert.equal(summary.canFinalize, false);
});

test('saved completeness is authoritative for finalization and correction notification gating', () => {
  assert.equal(documentReviewSummary({ document_completeness: { ready_for_further_processing: true, complete_count: 6, required_count: 6, pending_review_count: 0 } }).canFinalize, true);
  assert.equal(documentReviewSummary({ document_completeness: { ready_for_further_processing: false, needs_correction_count: 1, pending_review_count: 1 } }).canFinalize, false);
  const correction = documentReviewSummary({ document_completeness: { ready_for_further_processing: false, needs_correction_count: 1, pending_review_count: 0 } });
  assert.equal(correction.ready, false); assert.equal(correction.canFinalize, true);
  assert.equal(correction.label, 'Corrections needed');
});

test('infant ages are retained and valid lifespan dates measure age at death', () => {
  assert.equal(reviewAge({ deceased_age: 0 }), 0);
  assert.equal(reviewAge({ deceased_date_of_birth: '2026-11-01', deceased_date_of_death: '2026-11-12' }), 0);
  assert.equal(reviewAge({ deceased_date_of_birth: '1960-11-13', deceased_date_of_death: '2026-11-12' }), 65);
  assert.equal(reviewAge({}), 'Not recorded');
});

test('display dates use Manila and do not render broken values', () => {
  assert.match(formatReviewDate('2026-11-12'), /Nov 12, 2026/);
  assert.match(formatReviewDate('2026-11-12T16:30:00Z', true), /Nov 13, 2026/);
  assert.equal(formatReviewDate(null), 'Not recorded');
  assert.equal(formatReviewDate('invalid'), 'Not recorded');
});
