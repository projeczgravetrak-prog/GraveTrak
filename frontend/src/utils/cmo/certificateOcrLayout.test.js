import test from 'node:test';
import assert from 'node:assert/strict';
import { underlyingCauseRegion, underlyingCausePageReading, prepareCauseLine, agreeingCauseReadings, replaceUnderlyingReading } from './certificateOcrLayout.js';

const word = (text, x0, y0, x1, y1, confidence = 95) => ({ text, bbox: { x0, y0, x1, y1 }, confidence });
function layout() {
  return [{ paragraphs: [{ lines: [
    { text: 'CAUSE OF DEATH Interval between Onset & Death', bbox: { x0: 200, y0: 740, x1: 1500, y1: 760 },
      words: [word('Interval', 1170, 740, 1240, 758)] },
    { text: 'Immediate cause a Example condition 15 MINUTES', bbox: { x0: 280, y0: 769, x1: 1480, y1: 795 },
      words: [word('Immediate', 280, 769, 380, 785), word('cause', 385, 770, 436, 785),
        word('a', 570, 775, 580, 786), word('Example', 618, 769, 900, 788), word('15', 1290, 770, 1320, 795)] },
    { text: 'Underlying cause c Distorted words 2 HOURS', bbox: { x0: 303, y0: 808, x1: 1498, y1: 834 },
      words: [word('Underlying', 303, 817, 402, 834), word('cause', 407, 821, 458, 830),
        word('c', 570, 820, 580, 832), word('Distorted', 802, 808, 940, 832), word('2', 1246, 808, 1322, 834)] },
  ] }] }];
}

test('the cause crop uses detected labels, shared value alignment, and the interval boundary', () => {
  const region = underlyingCauseRegion(layout(), 1760, 2420);
  assert.ok(region);
  assert.ok(region.left > 458 && region.left < 618, 'Exclude labels and retain the start of the cause value');
  assert.ok(region.left + region.width < 1246, 'Exclude the duration column');
  assert.ok(region.top < 808 && region.top + region.height >= 834, 'Retain the cause row');
  assert.ok(region.top + region.height < 850, 'Exclude the next medical field');
});

test('a form without a detected interval column falls back to ordinary reading', () => {
  const blocks = layout(); blocks[0].paragraphs[0].lines.shift();
  assert.equal(underlyingCauseRegion(blocks, 1760, 2420), null);
});

test('ambiguous duplicate underlying-cause rows are not silently selected', () => {
  const blocks = layout(), lines = blocks[0].paragraphs[0].lines;
  lines.push({ ...lines[2] });
  assert.equal(underlyingCauseRegion(blocks, 1760, 2420), null);
});

test('an empty layout has no cause crop', () => {
  assert.equal(underlyingCauseRegion([], 1000, 1500), null);
  assert.equal(underlyingCauseRegion(null, 1000, 1500), null);
});

test('preprocessing removes yellow background and long rules while retaining short dark strokes', () => {
  const image = { width: 100, height: 6, data: new Uint8ClampedArray(100 * 6 * 4) };
  for (let index = 0; index < image.data.length; index += 4) image.data.set([230, 220, 180, 255], index);
  const dark = (x, y) => image.data.set([10, 10, 10, 255], (y * 100 + x) * 4);
  for (let x = 10; x < 90; x++) dark(x, 1);
  for (let y = 2; y < 5; y++) dark(5, y);
  prepareCauseLine(image, 130);
  assert.equal(image.data[0], 255);
  assert.equal(image.data[(1 * 100 + 50) * 4], 255);
  assert.equal(image.data[(3 * 100 + 5) * 4], 0);
  assert.equal(image.data[3], 255);
});

test('two agreeing readings produce a suggestion while preserving the literal wording', () => {
  assert.equal(agreeingCauseReadings([
    { text: '“EXAMPLE CONDITION —\n', confidence: 45 },
    { text: 'Example condition', confidence: 57 },
  ]), 'EXAMPLE CONDITION');
});

test('disagreement, very low confidence and duration-only text do not produce a suggestion', () => {
  assert.equal(agreeingCauseReadings([{ text: 'Example condition', confidence: 95 }, { text: 'Different condition', confidence: 95 }]), '');
  assert.equal(agreeingCauseReadings([{ text: 'Example condition', confidence: 20 }, { text: 'Example condition', confidence: 25 }]), '');
  assert.equal(agreeingCauseReadings([{ text: '15 HOURS', confidence: 95 }, { text: '15 HOURS', confidence: 95 }]), '');
  assert.equal(agreeingCauseReadings([{ text: 'Example condition', confidence: 95 }]), '');
});

test('focused reading updates only the underlying row and drops an unreliable row without borrowing another cause', () => {
  const text = 'CERTIFICATE OF DEATH\nImmediate cause: Example immediate condition\nUnderlying cause c GARBLED 2 HOURS\nOther significant conditions: Different condition';
  const updated = replaceUnderlyingReading(text, 'Example underlying condition');
  assert.match(updated, /Underlying cause: Example underlying condition/);
  assert.match(updated, /Immediate cause: Example immediate condition/);
  const omitted = replaceUnderlyingReading(text, '');
  assert.doesNotMatch(omitted, /Underlying cause|GARBLED/);
  assert.match(omitted, /Other significant conditions: Different condition/);
  assert.equal(replaceUnderlyingReading('Immediate cause: Example condition', 'Example underlying condition'), 'Immediate cause: Example condition');
});

function readableLayout() {
  const blocks = layout(), anchor = blocks[0].paragraphs[0].lines[2];
  anchor.words = [...anchor.words.slice(0, 3), word('Example', 618, 808, 850, 832, 88),
    word('condition', 870, 808, 1180, 832, 92), word('——', 1200, 808, 1220, 832, 5),
    word('2', 1246, 808, 1322, 834, 95)];
  return blocks;
}

test('the page reading scores all value words without form-line punctuation or duration columns', () => {
  const blocks = readableLayout(), region = underlyingCauseRegion(blocks, 1760, 2420);
  const reading = underlyingCausePageReading(blocks, region);
  assert.equal(reading.text, 'Example condition ——');
  assert.equal(reading.confidence, 88);
  assert.equal(reading.source, 'page');
});

test('a clear labelled page reading can corroborate a focused reading despite noisy outer rule marks', () => {
  assert.equal(agreeingCauseReadings([
    { text: 'Example condition —— —', confidence: 70, source: 'page' },
    { text: '~EXAMPLE CONDITION —— — —', confidence: 54, source: 'focused-130' },
    { text: '~EXAMPLE CONDITION _ —', confidence: 35, source: 'focused-170' },
  ]), 'Example condition');
});

test('an uncertain value word is retained and lowers the page score instead of being silently dropped', () => {
  const blocks = readableLayout(); blocks[0].paragraphs[0].lines[2].words[3].confidence = 12;
  const reading = underlyingCausePageReading(blocks, underlyingCauseRegion(blocks, 1760, 2420));
  assert.equal(reading.text, 'Example condition ——');
  assert.equal(reading.confidence, 12);
  assert.equal(agreeingCauseReadings([reading, { text: 'Example condition', confidence: 95 }]), '');
});

test('a single confident page result cannot replace two low-confidence focused readings', () => {
  assert.equal(agreeingCauseReadings([
    { text: 'Example condition', confidence: 88 },
    { text: '~Example condition —', confidence: 35 },
    { text: '~Example condition —', confidence: 20 },
  ]), '');
});

test('clipped value words and duplicated underlying rows cannot corroborate a cropped phrase', () => {
  for (const boundary of ['left', 'right']) {
    const blocks = readableLayout(), region = underlyingCauseRegion(blocks, 1760, 2420);
    if (boundary === 'left') blocks[0].paragraphs[0].lines[2].words[3].bbox.x0 = region.left - 1;
    else blocks[0].paragraphs[0].lines[2].words[4].bbox.x1 = region.left + region.width + 1;
    assert.equal(underlyingCausePageReading(blocks, region), null);
  }
  const blocks = readableLayout(), region = underlyingCauseRegion(blocks, 1760, 2420);
  blocks[0].paragraphs[0].lines.push(blocks[0].paragraphs[0].lines[2]);
  assert.equal(underlyingCausePageReading(blocks, region), null);
});

test('blank underlying values cannot borrow a confident immediate or contributing cause', () => {
  const blocks = readableLayout(), region = underlyingCauseRegion(blocks, 1760, 2420);
  const lines = blocks[0].paragraphs[0].lines;
  lines[2].words = lines[2].words.slice(0, 3);
  lines.push({ text: 'Other significant conditions Example condition', words: [word('Example', 618, 808, 850, 832, 99)] });
  assert.equal(underlyingCausePageReading(blocks, region), null);
  assert.equal(underlyingCausePageReading(blocks, null), null);
});
