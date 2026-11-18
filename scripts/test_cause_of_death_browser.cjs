// Full browser integration with synthetic files, actual OCR/PDF engines, and an isolated API.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), output = path.join(root, '.tmp/cause-of-death-review');
fs.mkdirSync(output, { recursive: true });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function rasterPdf(jpeg, width, height) {
  const content = `q ${width} 0 0 ${height} 0 0 cm /Im1 Do Q`;
  const objects = [Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'), Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`),
    Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, Buffer.from('\nendstream')]),
    Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)];
  let data = Buffer.from('%PDF-1.4\n'); const offsets = [0];
  objects.forEach((object, index) => { offsets.push(data.length); data = Buffer.concat([data, Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from('\nendobj\n')]); });
  const xref = data.length;
  return Buffer.concat([data, Buffer.from(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF`)]);
}
let api, chrome, server, socket; const errors = [], requests = [], openedWindows = [];
(async () => { try {
  const build = spawnSync(process.execPath, [path.join(root, 'frontend/node_modules/vite/bin/vite.js'), 'build'], {
    cwd: path.join(root, 'frontend'), env: { ...process.env, VITE_API_BASE: '/api' }, windowsHide: true, encoding: 'utf8',
  });
  assert.equal(build.status, 0, build.stderr || build.stdout);
  console.log('Isolated browser-test build ready.');
  api = spawn(path.join(root, '.tmp/burial-workflow-python/python.exe'), ['-u', path.join(__dirname, 'cause_of_death_browser_server.py')], { cwd: root, windowsHide: true });
  let log = '', fixture;
  api.stdout.on('data', data => { log += data; for (const line of log.split(/\r?\n/)) { try { const parsed = JSON.parse(line); if (parsed.ready) fixture = parsed; } catch {} } });
  api.stderr.on('data', data => { log += data; });
  for (let index = 0; index < 300 && !fixture; index++) await delay(100);
  assert.ok(fixture, 'Fixture did not start: ' + log.replace(/"token":\s*"[^"]+"/g, '"token":"redacted"'));
  // The fixture prints its token before runserver binds. Wait for an actual
  // authenticated response so startup timing cannot look like a product failure.
  let apiReady = false;
  for (let index = 0; index < 200; index++) {
    try {
      const response = await fetch('http://127.0.0.1:8019/api/profile/', { headers: { Authorization: 'Token ' + fixture.token } });
      if (response.ok) { apiReady = true; break; }
    } catch {}
    await delay(100);
  }
  assert.ok(apiReady, 'Disposable API did not become ready.');
  const dist = path.join(root, 'frontend/dist');
  server = http.createServer((request, response) => {
    if (request.url.startsWith('/api/')) {
      const proxy = http.request({ hostname: '127.0.0.1', port: 8019, path: request.url, method: request.method, headers: { ...request.headers, host: '127.0.0.1:8019' } }, upstream => { response.writeHead(upstream.statusCode, upstream.headers); upstream.pipe(response); });
      request.pipe(proxy); proxy.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end(); }); return;
    }
    let file = path.resolve(dist, '.' + new URL(request.url, 'http://localhost').pathname);
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    response.setHeader('Content-Type', ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.gz': 'application/gzip' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(5182, '127.0.0.1', resolve));
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9350', `--user-data-dir=${fs.mkdtempSync(path.join(output, 'chrome-'))}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let tabs;
  for (let index = 0; index < 120; index++) { try { tabs = await (await fetch('http://127.0.0.1:9350/json')).json(); break; } catch { await delay(100); } }
  assert.ok(tabs, 'Headless Chrome did not start');
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0; const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const task = pending.get(message.id); pending.delete(message.id); message.error ? task.reject(message.error) : task.resolve(message.result); }
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    else if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
    else if (message.method === 'Page.windowOpen') openedWindows.push(message.params.url);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++sequence, { resolve, reject }); socket.send(JSON.stringify({ id: sequence, method, params })); });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const wait = async (expression, attempts = 300) => {
    for (let index = 0; index < attempts; index++) { if (await evaluate(expression)) return; await delay(100); }
    throw Error('Timeout: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-3000)') + '\n' + errors.join('\n')
      + '\nAPI requests: ' + requests.filter(url => url.includes('/api/')).slice(-12).join('\n')
      + '\nFixture: ' + log.slice(-2000).replace(/"token":\s*"[^"]+"/g, '"token":"redacted"'));
  };
  const click = async (selector, text) => {
    const find = `[...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.includes(${JSON.stringify(text)}) && node.getBoundingClientRect().height && !node.disabled)`;
    await wait(`!!(${find})`);
    assert.ok(await evaluate(`(() => { const node = ${find}; if (!node) return false; node.click(); return true; })()`), 'Missing button ' + text);
  };
  const fill = async (selector, value) => evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(node, ${JSON.stringify(value)}); node.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const screenshot = async name => fs.writeFileSync(path.join(output, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const openReview = async name => {
    await wait(`!![...document.querySelectorAll('.aw-card')].find(node => node.textContent.includes(${JSON.stringify('CAUSE-' + name)}))`);
    await evaluate(`[...document.querySelectorAll('.aw-card')].find(node => node.textContent.includes(${JSON.stringify('CAUSE-' + name)})).querySelector('.btn-primary').click()`);
    await wait("!!document.querySelector('.document-review-overlay')");
    await click('.dcr-document-list button', 'Certified True Copy');
    await evaluate("document.querySelector('.dcr-applicant-details').open = true");
  };
  const closeReview = async () => { await click('.dcr-footer button', 'Close'); await wait("!document.querySelector('.document-review-overlay')"); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*', '*cdn.jsdelivr.net*', '*tile.openstreetmap.org*', '*basemaps.cartocdn.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('authToken', ${JSON.stringify(fixture.token)});` });
  await send('Page.navigate', { url: 'http://127.0.0.1:5182/admin' });
  await wait("!!document.querySelector('.mayor-sidebar')");
  console.log('Mayor application loaded from the disposable API.');
  await click('.mayor-sidebar button', 'Applications');

  // Native-text PDF reading, staff confirmation, and persistence after reopening.
  await openReview('PDF');
  await wait("document.querySelector('.dcr-cause textarea')?.value === 'Diabetes mellitus' || document.querySelector('.dcr-cause-status')?.textContent.includes('manual entry needed')");
  if (await evaluate("document.querySelector('.dcr-cause textarea')?.value !== 'Diabetes mellitus'")) {
    const diagnostic = await evaluate(`(async () => { try { const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('/deathCertificateReader-'))?.name; const reader = await import(url); const response = await fetch('/api/burial-applications/${fixture.apps.PDF}/', { headers: { Authorization: 'Token ' + localStorage.getItem('authToken') } }); const app = await response.json(); const certificate = app.documents.find(document => document.document_type === 'death_certificate'); const file = await fetch(new URL(certificate.document_file).pathname, { headers: { Authorization: 'Token ' + localStorage.getItem('authToken') } }); const text = await reader.readDeathCertificate(await file.blob()); return 'Read text length: ' + text.length; } catch (error) { return error.stack || error.message; } })()`);
    throw Error('PDF reader failed: ' + diagnostic);
  }
  assert.ok(await evaluate("document.querySelector('.dcr-cause').textContent.includes('For confirmation')"));
  // Expanded PDFs stay in the same page. Escape closes only the full viewer.
  await wait("!document.querySelector('.dcr-preview-open').disabled");
  await evaluate("document.querySelector('.dcr-preview-open').focus()");
  const pagesBefore = (await (await fetch('http://127.0.0.1:9350/json')).json()).filter(tab => tab.type === 'page').length;
  await click('.dcr-preview-open', 'Open full document');
  await wait("!!document.querySelector('.full-document-dialog:modal iframe')");
  // Chrome's built-in PDF renderer initializes after the iframe is mounted.
  await delay(1500);
  await screenshot('full-document-pdf-desktop');
  assert.equal((await (await fetch('http://127.0.0.1:9350/json')).json()).filter(tab => tab.type === 'page').length, pagesBefore, 'Opening a document created another tab');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await wait("!document.querySelector('.full-document-dialog')");
  assert.ok(await evaluate("!!document.querySelector('.document-review-overlay')"), 'Escape closed the review behind the full viewer');
  assert.ok(await evaluate("document.activeElement === document.querySelector('.dcr-preview-open')"), 'Focus did not return to the preview button');
  await click('.dcr-cause button', 'Save & confirm');
  await wait("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'");
  await screenshot('pdf-confirmed-desktop');
  await closeReview(); await openReview('PDF');
  await wait("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'");
  assert.equal(await evaluate("document.querySelector('.dcr-cause textarea').value"), 'Diabetes mellitus');
  await closeReview();
  console.log('PASS: native PDF reading and confirmed persistence.');

  // A malformed/example upload has an explicit fallback; staff can still save.
  await openReview('MANUAL');
  await wait("document.querySelector('.dcr-cause-status')?.textContent.includes('manual entry needed')");
  await fill('.dcr-cause textarea', 'Staff-transcribed certificate cause');
  await click('.dcr-cause button', 'Save & confirm');
  await wait("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'");
  assert.ok(await evaluate("document.querySelector('.dcr-cause').textContent.includes('Entered manually')"));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('.dcr-cause').scrollIntoView({ block: 'center' })");
  await screenshot('manual-confirmed-mobile');
  assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2"), 'Mobile page overflow');
  await closeReview();
  console.log('PASS: unreadable-file fallback, manual save, and mobile layout.');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });

  // Upload a genuine raster fixture, so the real browser OCR engine must run.
  const upload = await evaluate(`(async () => { const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 900; const context = canvas.getContext('2d'); context.fillStyle = 'white'; context.fillRect(0, 0, 1600, 900); context.fillStyle = 'black'; context.font = '40px Arial'; ['CERTIFICATE OF DEATH', 'Fictional Image Person', 'CAUSES OF DEATH', 'Immediate cause: Pneumonia', 'Underlying cause: Diabetes mellitus', 'Other significant conditions: None'].forEach((line, index) => context.fillText(line, 80, 100 + index * 100)); const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png')); const body = new FormData(); body.append('death_certificate', blob, 'synthetic-certificate.png'); const response = await fetch('/api/burial-applications/${fixture.apps.IMAGE}/upload-documents/', { method: 'POST', headers: { Authorization: 'Token ' + localStorage.getItem('authToken') }, body }); return { status: response.status, jpeg: canvas.toDataURL('image/jpeg', 0.95).split(',')[1] }; })()`);
  assert.equal(upload.status, 200);
  await openReview('IMAGE');
  await wait("document.querySelector('.dcr-cause textarea')?.value === 'Diabetes mellitus'", 1400);
  await wait("document.querySelector('.dcr-preview-canvas img')?.naturalWidth === 1600");
  assert.ok(await evaluate("document.querySelector('.dcr-file-meta').textContent.includes('synthetic-certificate.png')"), 'Replacement image metadata is stale');
  assert.ok(requests.some(url => url.includes('/document-ocr/worker.min.js')), 'Actual OCR worker was not loaded');
  await screenshot('image-scanned-desktop');
  await click('.dcr-preview-open', 'Open full document');
  await wait("document.querySelector('.full-document-dialog:modal img')?.naturalWidth === 1600");
  await evaluate("document.querySelector('[aria-label=\"Zoom in full document\"]').click()");
  await wait("document.querySelector('.full-document-zoom').textContent.includes('100%')");
  await evaluate("document.querySelector('[aria-label=\"Zoom in full document\"]').click()");
  await wait("document.querySelector('.full-document-zoom').textContent.includes('125%')");
  await click('.full-document-zoom button', 'Fit');
  await wait("document.querySelector('.full-document-canvas img').classList.contains('is-fit')");
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await screenshot('full-document-image-mobile');
  assert.ok(await evaluate("(() => { const box=document.querySelector('.full-document-dialog').getBoundingClientRect();return box.x>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1; })()"), 'Full document does not fit the mobile viewport');
  await click('.full-document-toolbar button', 'Back to preview');
  await wait("!document.querySelector('.full-document-dialog')");
  assert.ok(await evaluate("!!document.querySelector('.document-review-overlay')"));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await fill('.dcr-cause textarea', 'Corrected certificate transcription');
  await click('.dcr-cause button', 'Save & confirm');
  await wait("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'");
  assert.ok(await evaluate("document.querySelector('.dcr-cause').textContent.includes('Entered manually')"));
  await closeReview();

  // An image-only PDF exercises PDF rendering followed by actual OCR.
  const scanned = new FormData();
  scanned.append('death_certificate', new Blob([rasterPdf(Buffer.from(upload.jpeg, 'base64'), 1600, 900)], { type: 'application/pdf' }), 'synthetic-scanned.pdf');
  const scannedUpload = await fetch(`http://127.0.0.1:8019/api/burial-applications/${fixture.apps.SCANNED}/upload-documents/`, {
    method: 'POST', headers: { Authorization: 'Token ' + fixture.token }, body: scanned,
  });
  assert.equal(scannedUpload.status, 200);
  await openReview('SCANNED');
  await wait("document.querySelector('.dcr-cause textarea')?.value === 'Diabetes mellitus'", 1400);
  assert.ok(await evaluate("document.querySelector('.dcr-file-meta').textContent.includes('synthetic-scanned.pdf')"), 'Replacement PDF metadata is stale');
  await screenshot('scanned-pdf-desktop');
  await closeReview();

  // A persisted failure must not prevent the current reader from trying again.
  await openReview('RETRY');
  await wait("document.querySelector('.dcr-cause textarea')?.value === 'Diabetes mellitus'", 1400);
  assert.equal(await evaluate("document.querySelector('.dcr-cause-status')?.textContent"), 'For confirmation');
  await closeReview();
  for (const diagnostic of fixture.diagnostics || []) {
    await openReview(diagnostic.name);
    const expectedStatus = diagnostic.expected ? 'For confirmation' : 'Not detected clearly';
    await wait(`document.querySelector('.dcr-cause-status')?.textContent.startsWith(${JSON.stringify(expectedStatus)})`, 1400);
    assert.equal(await evaluate("document.querySelector('.dcr-cause textarea')?.value"), diagnostic.expected);
    assert.equal(await evaluate("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'"), false);
    await closeReview();
    console.log(`PASS: local diagnostic ${diagnostic.name} through the review UI and disposable API; original application untouched.`);
  }

  // Replace a previously readable, staff-confirmed certificate on the SAME
  // application, then resubmit the same bytes/name again to catch stale results.
  let resubmissionCases = 0;
  const localCases = JSON.parse(process.env.GRAVETRAK_CERTIFICATE_CASES || '[]');
  const firstDiagnostic = fixture.diagnostics?.[0];
  const applicationDocument = async () => {
    const response = await fetch(`http://127.0.0.1:8019/api/burial-applications/${fixture.apps[firstDiagnostic.name]}/`, {
      headers: { Authorization: 'Token ' + fixture.token },
    });
    assert.equal(response.status, 200);
    return (await response.json()).documents.find(document => document.document_type === 'death_certificate');
  };
  for (const [index, diagnostic] of (fixture.diagnostics || []).entries()) {
    if (!diagnostic.resubmit_to_first) continue;
    assert.ok(firstDiagnostic?.expected && diagnostic.expected && localCases[index]?.file, 'Replacement diagnostics need a readable first file and a replacement.');
    await openReview(firstDiagnostic.name);
    await wait(`document.querySelector('.dcr-cause textarea')?.value === ${JSON.stringify(firstDiagnostic.expected)}`);
    await click('.dcr-cause button', 'Save & confirm');
    await wait("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'");
    await closeReview();
    for (let repeat = 0; repeat < 2; repeat++) {
      const previous = await applicationDocument();
      assert.equal(previous.cause_of_death.verified, true);
      const body = new FormData();
      body.append('death_certificate', new Blob([fs.readFileSync(localCases[index].file)], { type: 'image/jpeg' }), 'replacement-certificate.jpg');
      const response = await fetch(`http://127.0.0.1:8019/api/burial-applications/${fixture.apps[firstDiagnostic.name]}/upload-documents/`, {
        method: 'POST', headers: { Authorization: 'Token ' + fixture.token }, body,
      });
      assert.equal(response.status, 200);
      const replacement = await applicationDocument();
      assert.notEqual(replacement.file_version, previous.file_version);
      assert.equal(replacement.cause_of_death.scan_status, 'not_scanned');
      assert.equal(replacement.cause_of_death.verified, false);
      assert.equal(replacement.cause_of_death.extracted_cause, '');
      const stale = await fetch(`http://127.0.0.1:8019/api/burial-documents/${previous.id}/scan-cause-of-death/`, {
        method: 'POST', headers: { Authorization: 'Token ' + fixture.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_version: previous.file_version, text: 'CERTIFICATE OF DEATH\nUnderlying cause: Stale old result' }),
      });
      assert.equal(stale.status, 409);
      await openReview(firstDiagnostic.name);
      await wait(`document.querySelector('.dcr-cause textarea')?.value === ${JSON.stringify(diagnostic.expected)}`, 1400);
      assert.equal(await evaluate("document.querySelector('.dcr-cause-status')?.textContent"), 'For confirmation');
      assert.ok(await evaluate("document.querySelector('.dcr-file-meta').textContent.includes('replacement-certificate.jpg')"));
      await click('.dcr-cause button', 'Save & confirm');
      await wait("document.querySelector('.dcr-cause-status')?.textContent === 'Verified'");
      await closeReview();
      resubmissionCases++;
    }
    console.log('PASS: same-application replacement and repeated same-filename resubmission clear old results, reject stale scans, and read the new cause.');
  }

  assert.equal(errors.length, 0, errors.join('\n'));
  assert.equal(openedWindows.length, 0, 'Document preview requested a new window');
  const result = { native_pdf: true, scanned_pdf: true, real_image_ocr: true, manual_fallback: true, staff_correction: true,
    persistence: true, retry_previous_failure: true, local_certificate: Boolean(fixture.diagnostics?.length),
    local_certificate_cases: fixture.diagnostics?.length || 0, mobile_layout: true,
    resubmission_cases: resubmissionCases,
    in_page_full_viewer: true, new_windows: openedWindows.length, runtime_exceptions: errors.length };
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(result, null, 2));
  console.log('PASS: in-page full PDF/image viewer without new tabs, Escape/back and focus restoration, text/scanned PDF reading, actual image OCR, manual fallback/correction, persistence, and mobile layout.');
} catch (error) { console.error(error); process.exitCode = 1; }
finally { socket?.close(); chrome?.kill(); api?.kill(); server?.close(); }
})();
