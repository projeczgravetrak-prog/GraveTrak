// Locate an explicitly labelled table row. Coordinates come from OCR, not a fixed template.
const labelText = word => String(word.text || '').replace(/[^a-z]/gi, '').toLowerCase();
const wordsOf = line => line.words || [];

export function underlyingCauseRegion(blocks, width, height) {
  const lines = (blocks || []).flatMap(block => (block.paragraphs || []).flatMap(paragraph => paragraph.lines || []));
  const anchors = lines.filter(line => /\bunderlying\s+cause\b/i.test(line.text || ''));
  if (anchors.length !== 1) return null;
  const anchor = anchors[0], words = wordsOf(anchor);
  const underlying = words.find(word => labelText(word) === 'underlying');
  const label = words.find(word => labelText(word) === 'cause');
  if (!underlying?.bbox || !label?.bbox || !anchor.bbox) return null;
  const labelHeight = Math.max(underlying.bbox.y1 - underlying.bbox.y0, label.bbox.y1 - label.bbox.y0, 8);
  const interval = lines.flatMap(wordsOf).find(word => labelText(word) === 'interval' && word.bbox?.x0 > width * 0.5
    && word.bbox.y0 <= anchor.bbox.y0 && anchor.bbox.y0 - word.bbox.y0 < height * 0.15);
  // Without the interval-column landmark, use the ordinary page reading.
  if (!interval) return null;
  const nearby = lines.filter(line => /\b(?:immediate|antecedent|underlying)\s+cause\b/i.test(line.text || '')
    && line.bbox && Math.abs(line.bbox.y0 - anchor.bbox.y0) < labelHeight * 10);
  const starts = nearby.flatMap(line => {
    const labelEnd = wordsOf(line).find(word => labelText(word) === 'cause')?.bbox?.x1;
    const value = wordsOf(line).find(word => word.bbox && word.bbox.x0 > Math.max(labelEnd || 0, label.bbox.x1)
      && word.bbox.x0 < interval.bbox.x0 && /^[a-z]{3}/i.test(word.text || '') && word.confidence >= 50);
    return value ? [value.bbox.x0] : [];
  });
  if (!starts.length) return null;
  const durations = nearby.flatMap(wordsOf).filter(word => /^\d+(?:\.\d+)?$/.test(word.text || '')
    && word.bbox?.x0 >= interval.bbox.x0).map(word => word.bbox.x0);
  const left = Math.max(0, Math.floor(Math.min(...starts) - labelHeight));
  const right = Math.min(width, Math.ceil(durations.length ? Math.min(...durations) - labelHeight * 0.7 : interval.bbox.x0 + labelHeight * 2));
  const top = Math.max(0, Math.floor(anchor.bbox.y0 - labelHeight * 0.7));
  const bottom = Math.min(height, Math.ceil(anchor.bbox.y1 + labelHeight * 0.25));
  if (right - left < 120 || bottom - top < 10 || bottom - top > labelHeight * 5) return null;
  return { left, top, width: right - left, height: bottom - top };
}

export function prepareCauseLine(image, threshold) {
  const { data, width, height } = image;
  for (let index = 0; index < data.length; index += 4) {
    const value = (data[index] + data[index + 1] + data[index + 2]) / 3 < threshold ? 0 : 255;
    data[index] = data[index + 1] = data[index + 2] = value;
  }
  // Remove long horizontal form rules while retaining the original file.
  const minimum = Math.max(25, width * 0.1);
  for (let y = 0; y < height; y++) {
    let start = 0;
    for (let x = 0; x <= width; x++) {
      if (x < width && data[(y * width + x) * 4] === 0) continue;
      if (x - start > minimum) for (let column = start; column < x; column++) {
        const index = (y * width + column) * 4;
        data[index] = data[index + 1] = data[index + 2] = 255;
      }
      start = x + 1;
    }
  }
  return image;
}

export function underlyingCausePageReading(blocks, region) {
  if (!region) return null;
  const anchors = (blocks || []).flatMap(block => (block.paragraphs || []).flatMap(paragraph => paragraph.lines || []))
    .filter(line => /\bunderlying\s+cause\b/i.test(line.text || ''));
  if (anchors.length !== 1) return null;
  const right = region.left + region.width, bottom = region.top + region.height;
  const rowWords = wordsOf(anchors[0]).filter(word => word.bbox
    && (word.bbox.y0 + word.bbox.y1) / 2 >= region.top && (word.bbox.y0 + word.bbox.y1) / 2 <= bottom);
  // A word crossing a crop boundary could be truncated. Do not use a partial
  // phrase as corroboration. Numeric duration columns can have oversized boxes.
  if (rowWords.some(word => /\p{L}/u.test(word.text || '')
    && ((word.bbox.x0 < region.left && word.bbox.x1 > region.left)
      || (word.bbox.x0 < right && word.bbox.x1 > right)))) return null;
  const words = rowWords.filter(word => word.bbox.x0 >= region.left && word.bbox.x1 <= right);
  const content = words.filter(word => /[\p{L}\p{N}]/u.test(word.text || ''));
  if (!content.length) return null;
  // Score the literal value words, not the form rules surrounding them. Keep
  // every value word, including low-confidence ones, so none is silently lost.
  return { text: words.map(word => word.text).join(' '),
    confidence: Math.min(...content.map(word => Number.isFinite(word.confidence) ? word.confidence : 0)), source: 'page' };
}

export function agreeingCauseReadings(readings) {
  const valid = readings.map(reading => ({ ...reading,
    text: (reading.text || '').trim().replace(/^[\s_~|“”"'—–=\-]+|[\s_~|“”"'—–=\-]+$/g, '').replace(/\s+/g, ' '),
  })).filter(reading => reading.confidence >= 40 && /[a-z]{3}/i.test(reading.text)
    && !/\b(?:underlying|immediate|antecedent|interval|hours?|minutes?|years?)\b/i.test(reading.text));
  if (valid.length < 2) return '';
  const first = valid[0].text;
  return valid.every(reading => reading.text.toUpperCase() === first.toUpperCase()) ? first : '';
}

export function replaceUnderlyingReading(text, cause) {
  // Omit an unreliable row rather than feeding garbled letters to the parser.
  // Other cause fields retain their labels and cannot become a fallback value.
  return text.replace(/^.*\bunderlying\s+cause\b.*$/im, cause ? `Underlying cause: ${cause}` : '');
}
