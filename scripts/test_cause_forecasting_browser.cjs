// Real React dashboard and Django API, synthetic records in disposable SQLite.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), output = path.join(root, '.tmp/predictive-browser');
fs.mkdirSync(output, { recursive: true });
const configuredModel = process.env.GRAVETRAK_FORECAST_MODEL || 'ets_aadn';
const configuredLabel = ({ moving_average: 'Moving average', ets_ann: 'ETS(A,N,N)', ets_aan: 'ETS(A,A,N)',
  ets_aadn: 'ETS(A,Ad,N)', ets_aada: 'ETS(A,Ad,A)' })[configuredModel];
assert.ok(configuredLabel, `Unsupported browser-test model: ${configuredModel}`);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let api, chrome, server, socket;
(async () => { try {
  const dist = path.join(output, 'dist');
  const build = spawnSync(process.execPath, [path.join(root, 'frontend/node_modules/vite/bin/vite.js'), 'build', '--outDir', dist], {
    cwd: path.join(root, 'frontend'), env: { ...process.env, VITE_API_BASE: '/api' }, windowsHide: true, encoding: 'utf8',
  });
  assert.equal(build.status, 0, build.stderr || build.stdout);
  const pythonPath = [path.join(root, 'backend'), process.env.PYTHONPATH].filter(Boolean).join(path.delimiter);
  api = spawn(process.env.GRAVETRAK_TEST_PYTHON || path.join(root, '.tmp/burial-workflow-python/python.exe'), ['-u', path.join(__dirname, 'cause_analytics_browser_server.py')], {
    cwd: root, env: { ...process.env, PYTHONPATH: pythonPath, GRAVETRAK_FORECAST_BROWSER_FIXTURE: '1' }, windowsHide: true,
  });
  let log = '', fixture;
  api.stdout.on('data', data => { log += data; for (const line of log.split(/\r?\n/)) { try { const value = JSON.parse(line); if (value.ready) fixture = value; } catch {} } });
  api.stderr.on('data', data => { log += data; });
  for (let i = 0; i < 300 && !fixture && api.exitCode === null; i++) await delay(100);
  assert.ok(fixture, 'Disposable API did not start: ' + log.replace(/"token":\s*"[^"]+"/g, '"token":"redacted"'));
  for (let i = 0; i < 200; i++) { try { if ((await fetch('http://127.0.0.1:8021/api/profile/', { headers: { Authorization: 'Token ' + fixture.token } })).ok) break; } catch {} await delay(100); }
  server = http.createServer((request, response) => {
    if (request.url.startsWith('/api/')) {
      const proxy = http.request({ hostname: '127.0.0.1', port: 8021, path: request.url, method: request.method, headers: { ...request.headers, host: '127.0.0.1:8021' } }, upstream => { response.writeHead(upstream.statusCode, upstream.headers); upstream.pipe(response); });
      request.pipe(proxy); proxy.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end(); }); return;
    }
    let file = path.resolve(dist, '.' + new URL(request.url, 'http://localhost').pathname);
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    response.setHeader('Content-Type', ({ '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(5184, '127.0.0.1', resolve));
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9356', `--user-data-dir=${fs.mkdtempSync(path.join(output, 'chrome-'))}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 120; i++) { try { tabs = await (await fetch('http://127.0.0.1:9356/json')).json(); break; } catch { await delay(100); } }
  assert.ok(tabs, 'Headless browser did not start.');
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0; const pending = new Map(), exceptions = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++sequence, { resolve, reject }); socket.send(JSON.stringify({ id: sequence, method, params })); });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const task = pending.get(message.id); pending.delete(message.id); message.error ? task.reject(message.error) : task.resolve(message.result); }
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    else if (message.method === 'Fetch.requestPaused') void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 503,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ detail: 'Synthetic forecast outage for testing.' })).toString('base64') });
  };
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert.ok(!result.exceptionDetails, result.exceptionDetails?.text); return result.result.value; };
  const wait = async expression => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await delay(100); } throw Error('Timed out: ' + expression); };
  const click = text => evaluate(`(() => {const node=[...document.querySelectorAll('.cause-forecast button')].find(n=>n.textContent.trim()===${JSON.stringify(text)});if(!node) throw Error('Missing button');node.click();})()`);
  const choose = (suffix, value) => evaluate(`(() => {const node=document.querySelector('.cause-forecast [id$="-${suffix}"]');node.value=${JSON.stringify(value)};node.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const ready = () => wait("document.querySelector('.cause-forecast')?.getAttribute('aria-busy')==='false' && !!document.querySelector('.cf-chart')");
  const screenshot = async name => { await delay(300); fs.writeFileSync(path.join(output, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*', '*cdn.jsdelivr.net*', '*tile.openstreetmap.org*', '*basemaps.cartocdn.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('authToken', ${JSON.stringify(fixture.token)});` });
  await send('Page.navigate', { url: 'http://127.0.0.1:5184/admin' }); await ready();
  assert.ok(await evaluate("document.querySelector('.cause-forecast [role=note]')?.textContent.includes('Database history includes randomly assigned cause labels')"));
  assert.ok(await evaluate("document.querySelector('.cause-analytics > [role=note]')?.textContent.includes('randomly assigned cause labels')"));
  assert.equal(await evaluate("document.querySelectorAll('.cf-summary article').length"), 4);
  assert.equal(await evaluate("document.querySelectorAll('.cause-forecast [id$=\"-horizon\"] option:not(:disabled)').length"), 3);
  await evaluate("document.querySelector('.cause-forecast').scrollIntoView({block:'start'})"); await screenshot('forecast-desktop');
  await choose('horizon', '3'); await ready();
  await evaluate("document.querySelector('.cf-chart .ca-monthly-data').open=true");
  assert.equal(await evaluate("[...document.querySelectorAll('.cf-chart tbody tr')].filter(n=>n.cells[1].textContent==='Forecast').length"), 36);
  await evaluate("document.querySelector('.cf-model-info').open=true");
  assert.ok(await evaluate("document.querySelector('.cf-model-info').textContent.includes('Final historical test')"));
  assert.ok(await evaluate(`document.querySelector('.cf-summary').textContent.includes(${JSON.stringify(configuredLabel)})`));
  await evaluate("document.querySelector('.cf-model-info').scrollIntoView({block:'start'})"); await screenshot('forecast-validation-desktop');
  await choose('cause', 'synthetic forecast test condition'); await ready();
  assert.ok(await evaluate("document.querySelector('.cf-chart header').textContent.includes('SYNTHETIC FORECAST TEST CONDITION')"));
  await choose('cause', 'pneumonia');
  await wait("document.querySelector('.cause-forecast .ca-empty-notice')?.textContent.includes('Insufficient')");
  assert.equal(await evaluate("document.querySelector('.cause-forecast [id$=\"-horizon\"]').disabled"), true);
  assert.equal(await evaluate("document.querySelector('.cf-chart')===null"), true);
  await choose('cause', ''); await ready();
  await send('Fetch.enable', { patterns: [{ urlPattern: '*cause-of-death-forecast*', requestStage: 'Request' }] });
  await evaluate("window.dispatchEvent(new Event('gravetrak_cause_analytics_updated'))");
  await wait("document.querySelector('.cause-forecast .ca-stale-note')?.textContent.includes('Synthetic forecast outage')");
  assert.equal(await evaluate("!!document.querySelector('.cf-chart')"), true);
  await click('Refresh forecasts');
  await wait("document.querySelector('.cause-forecast .ca-load-state[role=alert]')?.textContent.includes('Synthetic forecast outage')");
  assert.equal(await evaluate("document.querySelector('.cf-chart')===null"), true);
  await send('Fetch.disable'); await click('Retry forecasts'); await ready();
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('.cause-forecast').scrollIntoView({block:'start'})"); await screenshot('forecast-mobile');
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+2"), 'Forecast section overflows the mobile page.');
  await evaluate("document.querySelector('.cf-chart').scrollIntoView({block:'start'})"); await screenshot('forecast-chart-mobile');
  assert.equal(exceptions.length, 0, exceptions.join('\n'));
  const browserResult = JSON.stringify({ passed: true, source: 'synthetic disposable records',
    configured_model: configuredModel, displayed_model: configuredLabel,
    checks: ['real forecast API calculations', 'configured model label', '1/2/3-year controls', '36 forecast months',
      'category filter', 'insufficient category', 'model metrics', 'background failure', 'manual failure', 'retry', 'desktop/mobile layout'] }, null, 2);
  fs.writeFileSync(path.join(output, `result-${configuredModel}.json`), browserResult);
  fs.writeFileSync(path.join(output, 'result.json'), browserResult);
  console.log(`PASS: ${configuredLabel} API and dashboard, horizon/category controls, insufficient data, validation metrics, error recovery and desktop/mobile layout.`);
} finally { socket?.close(); chrome?.kill(); api?.kill(); if (server) await new Promise(resolve => server.close(resolve)); } })().catch(error => { console.error(error); process.exitCode = 1; });
