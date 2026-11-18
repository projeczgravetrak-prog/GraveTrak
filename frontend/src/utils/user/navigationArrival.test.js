import test from 'node:test';
import assert from 'node:assert/strict';
import { createArrivalDetector } from './navigationArrival.js';

const pin = [14, 121];
function fixture() {
  let time = 100000;
  const detector = createArrivalDetector(pin, { now: () => time });
  const fix = (extra = {}) => ({ timestamp: time, coords: { latitude: pin[0], longitude: pin[1], accuracy: 5, ...extra } });
  return { detector, fix, advance(ms) { time += ms; }, push(extra) { return detector.push(fix(extra)); } };
}

test('arrival needs two fresh nearby fixes over at least three seconds and emits only once', () => {
  const f = fixture(); assert.equal(f.push(), null);
  f.advance(1000); assert.equal(f.push(), null);
  f.advance(2000); const arrival = f.push(); assert.equal(arrival.distance, 0); assert.equal(arrival.accuracy, 5);
  f.advance(5000); assert.equal(f.push(), null); f.detector.resetPending(); f.advance(5000); assert.equal(f.push(), null);
});

test('coarse GPS at the exact destination cannot trigger arrival or continue the stability window', () => {
  const f = fixture(); f.push(); f.advance(3000); assert.equal(f.push({ accuracy: 25 }), null);
  f.advance(3000); assert.equal(f.push(), null); f.advance(3000); assert.ok(f.push());
});

test('being at a path endpoint twenty metres away from the actual pin is not arrival', () => {
  const f = fixture(); const point = { latitude: 14.00018 };
  assert.equal(f.push(point), null); f.advance(5000); assert.equal(f.push(point), null);
});

test('leaving the radius resets proximity and a later return starts a new stability window', () => {
  const f = fixture(); f.push(); f.advance(3000); assert.equal(f.push({ latitude: 14.001 }), null);
  f.advance(3000); assert.equal(f.push(), null); f.advance(3000); assert.ok(f.push());
});

test('stale, invalid and future fixes never trigger arrival', () => {
  for (const mutate of [p => ({ ...p, timestamp: p.timestamp - 11000 }), p => ({ ...p, timestamp: p.timestamp + 5000 }),
    p => ({ ...p, coords: { ...p.coords, accuracy: Infinity } }), p => ({ ...p, coords: { ...p.coords, accuracy: 0 } }),
    p => ({ ...p, coords: { ...p.coords, latitude: NaN } }), p => ({ ...p, timestamp: undefined })]) {
    const f = fixture(); assert.equal(f.detector.push(mutate(f.fix())), null); f.advance(5000); assert.equal(f.detector.push(mutate(f.fix())), null);
  }
});

test('duplicate timestamps cannot count as a second fix and long gaps restart confirmation', () => {
  const f = fixture(), first = f.fix(); f.detector.push(first); f.advance(4000); assert.equal(f.detector.push(first), null);
  f.advance(16000); assert.equal(f.push(), null); f.advance(3000); assert.ok(f.push());
});

test('GPS loss resets pending arrival and disposed sessions cannot notify', () => {
  const f = fixture(); f.push(); f.advance(5000); f.detector.resetPending(); assert.equal(f.push(), null);
  f.advance(5000); f.detector.dispose(); assert.equal(f.push(), null);
  assert.equal(createArrivalDetector([NaN, 121]).push(f.fix()), null);
});
