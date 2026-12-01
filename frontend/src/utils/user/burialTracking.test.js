import test from 'node:test';
import assert from 'node:assert/strict';
import { burialTrackingState, burialTrackingStep, burialTrackingTimeline } from './burialTracking.js';

test('stale location and date fields never advance review or closed-early applications', () => {
  for (const status of ['pending_review', 'for_interview', 'rejected', 'cancelled']) {
    const tracking = burialTrackingState({
      status,
      burial_location: 'Stale assignment',
      assigned_plot_info: { plot_id: 'STALE-PLOT' },
      burial_executed_date: '2026-11-15',
    });
    assert.equal(tracking.rawStatus, status);
    assert.equal(tracking.assignmentLocation, '');
    assert.equal(tracking.isAssigned, false);
    assert.equal(tracking.isBurialCompleted, false);
    assert.equal(tracking.canRequestTransfer, false);
  }
});

test('an assigned niche uses the saved location and waits for staff confirmation', () => {
  const tracking = burialTrackingState({
    status: 'slot_assigned',
    burial_location: ' New Cemetery: Section A, Floor 1, Column 2 [A-new-F1-C2] ',
    assigned_plot_info: { plot_id: 'PREVIOUS-PLOT' },
  });
  assert.equal(tracking.assignmentLocation, 'New Cemetery: Section A, Floor 1, Column 2 [A-new-F1-C2]');
  assert.equal(tracking.isClosed, false);
  assert.equal(tracking.canRequestTransfer, true);
  assert.equal(burialTrackingStep(tracking), 4);
  const timeline = burialTrackingTimeline(tracking);
  assert.equal(timeline.find(stage => stage.label === 'Interview').reached, false);
  assert.equal(timeline.at(-1).reached, false);
});

test('a historical burial can be confirmed without a known burial date', () => {
  const tracking = burialTrackingState({
    status: 'completed',
    assigned_plot_info: { plot_id: 'SAVED-GROUND-PLOT' },
    burial_executed_date: null,
  });
  assert.equal(tracking.assignmentLocation, 'Grave Plot SAVED-GROUND-PLOT');
  assert.equal(tracking.isClosed, true);
  assert.equal(tracking.isBurialCompleted, true);
  assert.equal(burialTrackingStep(tracking), 5);
  assert.equal(burialTrackingTimeline(tracking).at(-1).reached, true);
});

test('an assigned legacy record without a location does not offer transfer', () => {
  const tracking = burialTrackingState({ status: 'fully_approved', deceased_name: 'Fictional same name' });
  assert.equal(tracking.isAssigned, true);
  assert.equal(tracking.assignmentLocation, '');
  assert.equal(tracking.canRequestTransfer, false);
  assert.equal(tracking.isBurialCompleted, false);
});
