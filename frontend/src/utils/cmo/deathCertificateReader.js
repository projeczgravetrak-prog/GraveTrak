// Loaded only in the Mayor's certificate review. OCR runs locally in a disposable worker.
import { underlyingCauseRegion, underlyingCausePageReading, prepareCauseLine, agreeingCauseReadings, replaceUnderlyingReading } from './certificateOcrLayout.js';
const MAX_PAGES = 4;
const MAX_PIXELS = 9000000;

const checkAbort = signal => { if (signal.aborted) throw new DOMException('Reading cancelled.', 'AbortError'); };

function abortable(promise, signal) {
  checkAbort(signal);
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('Reading cancelled.', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

function textLines(items) {
  let previousY;
  return items.map(item => {
    if (!('str' in item)) return '';
    const y = item.transform?.[5];
    const prefix = previousY !== undefined && Math.abs(y - previousY) > 3 ? '\n' : ' ';
    previousY = y;
    return prefix + item.str + (item.hasEOL ? '\n' : '');
  }).join('');
}

export async function readDeathCertificate(blob, { signal: outerSignal, onProgress = () => {}, onDiagnostics = () => {} } = {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  const abort = () => controller.abort();
  outerSignal?.addEventListener('abort', abort, { once: true });
  if (outerSignal?.aborted) abort();
  const timeout = setTimeout(abort, 120000);
  let worker, pdf, loadingTask, bitmap;
  const stopWorker = () => { worker?.terminate().catch(() => {}); };
  signal.addEventListener('abort', stopWorker, { once: true });
  const refineCause = async (canvas, data, source = canvas) => {
    const region = underlyingCauseRegion(data.blocks, canvas.width, canvas.height);
    onDiagnostics({ region });
    if (!region) return { text: data.text, located: false, cause: '' };
    const ratioX = source.width / canvas.width, ratioY = source.height / canvas.height;
    const original = { left: Math.floor(region.left * ratioX), top: Math.floor(region.top * ratioY),
      width: Math.ceil(region.width * ratioX), height: Math.ceil(region.height * ratioY) };
    const pageReading = underlyingCausePageReading(data.blocks, region);
    const readings = pageReading ? [pageReading] : [];
    onProgress('Reading the cause-of-death line…');
    try {
      await abortable(worker.setParameters({ tessedit_pageseg_mode: '7', preserve_interword_spaces: '1' }), signal);
      for (const threshold of [130, 170]) {
        checkAbort(signal);
        const line = document.createElement('canvas');
        line.width = original.width + 40; line.height = original.height + 18;
        const enlarged = document.createElement('canvas');
        try {
          const context = line.getContext('2d', { willReadFrequently: true });
          context.fillStyle = 'white'; context.fillRect(0, 0, line.width, line.height);
          context.drawImage(source, original.left, original.top, original.width, original.height, 20, 8, original.width, original.height);
          const pixels = context.getImageData(0, 0, line.width, line.height);
          context.putImageData(prepareCauseLine(pixels, threshold), 0, 0);
          const scale = Math.min(3, 2400 / line.width);
          enlarged.width = Math.round(line.width * scale); enlarged.height = Math.round(line.height * scale);
          const expanded = enlarged.getContext('2d');
          expanded.imageSmoothingEnabled = false;
          expanded.drawImage(line, 0, 0, enlarged.width, enlarged.height);
          const result = await abortable(worker.recognize(enlarged), signal);
          readings.push({ text: result.data.text, confidence: result.data.confidence, source: `focused-${threshold}` });
        } finally { line.width = line.height = enlarged.width = enlarged.height = 0; }
      }
    } finally {
      if (!signal.aborted) await worker.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '0' }).catch(() => {});
    }
    const cause = agreeingCauseReadings(readings);
    onDiagnostics({ original, readings, agreed: Boolean(cause) });
    return { text: replaceUnderlyingReading(data.text, cause), located: true, cause };
  };
  const recognize = async (canvas, source = canvas) => {
    checkAbort(signal);
    if (!worker) {
      const { createWorker } = await import('tesseract.js');
      checkAbort(signal);
      const root = new URL(`${import.meta.env.BASE_URL}document-ocr/`, window.location.origin);
      const creating = createWorker('eng', 1, {
        workerPath: new URL('worker.min.js', root).href,
        corePath: root.href.replace(/\/$/, ''), langPath: root.href.replace(/\/$/, ''),
        // Do not reuse a different English model left by an older OCR reader.
        cachePath: 'gravetrak-eng-best-int-v1',
        workerBlobURL: false,
        logger: event => { if (event.status === 'recognizing text') onProgress('Reading certificate…'); },
        errorHandler: () => {},
      });
      creating.then(created => { if (signal.aborted) void created.terminate(); }, () => {});
      worker = await abortable(creating, signal);
      checkAbort(signal);
    }
    let ordinaryText = '', located = false;
    // Start every page/scan explicitly in whole-page mode. The engine's default
    // single-block mode misses some forms, while other layouts need that mode as
    // a fallback. Never rely on parameters left by a preceding line/page read.
    for (const mode of ['3', '6']) {
      await abortable(worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '0' }), signal);
      if (mode === '6') onProgress('Checking the certificate layout…');
      const { data } = await abortable(worker.recognize(canvas, {}, { text: true, blocks: true }), signal);
      checkAbort(signal);
      const result = await refineCause(canvas, data, source);
      located ||= result.located;
      if (result.cause) return result.text;
      // Plain, explicitly labelled non-table layouts retain their ordinary text
      // path. Once a bounded table row was found, an uncertain row is omitted.
      if (!ordinaryText || !/\bunderlying\s+cause\b/i.test(ordinaryText)) ordinaryText = data.text;
    }
    return located ? replaceUnderlyingReading(ordinaryText, '') : ordinaryText;
  };
  try {
    checkAbort(signal);
    if (!blob.size || blob.size > 10 * 1024 * 1024) throw new Error('Choose manual entry for this file.');
    const header = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
    if (header === '%PDF-') {
      const [{ getDocument, GlobalWorkerOptions }, { default: workerSrc }] = await Promise.all([
        import('pdfjs-dist/build/pdf.mjs'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      checkAbort(signal);
      GlobalWorkerOptions.workerSrc = workerSrc;
      loadingTask = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, enableScripting: false, useSystemFonts: true });
      signal.addEventListener('abort', () => { loadingTask.destroy().catch(() => {}); }, { once: true });
      pdf = await loadingTask.promise;
      const pages = [], native = [];
      for (let number = 1; number <= Math.min(MAX_PAGES, pdf.numPages); number++) {
        checkAbort(signal);
        const page = await pdf.getPage(number);
        pages.push(page);
        native.push(textLines((await page.getTextContent()).items));
      }
      // Text-based PDFs can be read without loading the OCR engine.
      if (/\bunderlying\s+cause\b/i.test(native.join('\n'))) return native.join('\n').slice(0, 100000);
      const text = [];
      for (const [index, page] of pages.entries()) {
        checkAbort(signal);
        onProgress(`Reading certificate, page ${index + 1} of ${pages.length}…`);
        const original = page.getViewport({ scale: 1 });
        const scale = Math.min(3, 3000 / Math.max(original.width, original.height), Math.sqrt(MAX_PIXELS / (original.width * original.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        try {
          const render = page.render({ canvasContext: canvas.getContext('2d'), viewport });
          const cancelRender = () => render.cancel();
          signal.addEventListener('abort', cancelRender, { once: true });
          try { await render.promise; } finally { signal.removeEventListener('abort', cancelRender); }
          text.push(await recognize(canvas));
        } finally { canvas.width = canvas.height = 0; }
      }
      return text.join('\n').slice(0, 100000);
    }
    bitmap = await createImageBitmap(blob);
    checkAbort(signal);
    // Keep native pixels for page layout. Enlarging the entire scan can merge
    // text with form rules and move the detected cause-row boundaries.
    // The isolated cause line is enlarged separately, after preprocessing.
    const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height), Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    try {
      const context = canvas.getContext('2d');
      context.fillStyle = 'white'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return (await recognize(canvas, bitmap)).slice(0, 100000);
    } finally { canvas.width = canvas.height = 0; }
  } finally {
    clearTimeout(timeout);
    outerSignal?.removeEventListener('abort', abort);
    signal.removeEventListener('abort', stopWorker);
    await worker?.terminate().catch(() => {});
    await loadingTask?.destroy().catch(() => {});
    bitmap?.close();
  }
}
