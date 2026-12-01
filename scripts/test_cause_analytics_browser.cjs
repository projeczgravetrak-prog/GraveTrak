// Exercise the real Mayor dashboard and aggregate API using synthetic, disposable data.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), output = path.join(root, '.tmp/cause-analytics-browser');
fs.mkdirSync(output, { recursive: true });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let api, chrome, server, socket;
const exceptions = [], requests = [];
(async () => { try {
  const build = spawnSync(process.execPath, [path.join(root, 'frontend/node_modules/vite/bin/vite.js'), 'build'], {
    cwd: path.join(root, 'frontend'), env: { ...process.env, VITE_API_BASE: '/api' }, windowsHide: true, encoding: 'utf8',
  });
  assert.equal(build.status, 0, build.stderr || build.stdout);
  console.log('Analytics browser-test build ready.');
  api = spawn(path.join(root, '.tmp/burial-workflow-python/python.exe'), ['-u', path.join(__dirname, 'cause_analytics_browser_server.py')], { cwd: root, windowsHide: true });
  let log = '', fixture;
  api.stdout.on('data', data => { log += data; for (const line of log.split(/\r?\n/)) { try { const value = JSON.parse(line); if (value.ready) fixture = value; } catch {} } });
  api.stderr.on('data', data => { log += data; });
  for (let i = 0; i < 300 && !fixture; i++) await delay(100);
  assert.ok(fixture, 'Disposable API fixture did not start: ' + log.replace(/"token":\s*"[^"]+"/g, '"token":"redacted"'));
  let ready = false;
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch('http://127.0.0.1:8021/api/profile/', { headers: { Authorization: 'Token ' + fixture.token } })).ok) { ready = true; break; } } catch {}
    await delay(100);
  }
  assert.ok(ready, 'Disposable API did not bind its port.');
  const dist = path.join(root, 'frontend/dist');
  server = http.createServer((request, response) => {
    if (request.url.startsWith('/api/')) {
      const proxy = http.request({ hostname: '127.0.0.1', port: 8021, path: request.url, method: request.method, headers: { ...request.headers, host: '127.0.0.1:8021' } }, upstream => { response.writeHead(upstream.statusCode, upstream.headers); upstream.pipe(response); });
      request.pipe(proxy); proxy.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end(); }); return;
    }
    let file = path.resolve(dist, '.' + new URL(request.url, 'http://localhost').pathname);
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    response.setHeader('Content-Type', ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.gz': 'application/gzip' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(5184, '127.0.0.1', resolve));
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9356', `--user-data-dir=${fs.mkdtempSync(path.join(output, 'chrome-'))}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 120; i++) { try { tabs = await (await fetch('http://127.0.0.1:9356/json')).json(); break; } catch { await delay(100); } }
  assert.ok(tabs, 'Browser did not start.');
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++sequence, { resolve, reject }); socket.send(JSON.stringify({ id: sequence, method, params })); });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const task = pending.get(message.id); pending.delete(message.id); message.error ? task.reject(message.error) : task.resolve(message.result); }
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    else if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
    else if (message.method === 'Fetch.requestPaused') void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 503,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ detail: 'Analytics temporarily unavailable.' })).toString('base64') });
  };
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const wait = async expression => {
    for (let i = 0; i < 300; i++) { if (await evaluate(expression)) return; await delay(100); }
    throw Error('Timeout: ' + expression + '\n' + await evaluate("document.querySelector('.cause-analytics')?.innerText || document.body.innerText.slice(-1800)") + '\n' + exceptions.join('\n'));
  };
  const click = async (selector, text) => {
    const target = `[...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.includes(${JSON.stringify(text)}) && !node.disabled)`;
    await wait(`!!(${target})`); await evaluate(`(${target}).click()`);
  };
  const choose = (suffix, value) => evaluate(`(() => { const node = document.querySelector('.cause-analytics [id$="-${suffix}"]'); node.value=${JSON.stringify(value)}; node.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const input = (suffix, value) => evaluate(`(() => { const node=document.querySelector('.cause-analytics [id$="-${suffix}"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,${JSON.stringify(value)}); node.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  const loaded = () => wait("document.querySelector('.cause-analytics')?.getAttribute('aria-busy') === 'false' && !!document.querySelector('.ca-summary')");
  const metric = index => evaluate(`document.querySelectorAll('.ca-summary article > strong')[${index}].textContent`);
  const apply = async () => { await click('.ca-filter-form button', 'Apply filters'); await loaded(); };
  const screenshot = async name => {
    // Let the existing card/graph entrance animations finish before visual QA.
    await delay(650);
    fs.writeFileSync(path.join(output, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  };

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*', '*cdn.jsdelivr.net*', '*tile.openstreetmap.org*', '*basemaps.cartocdn.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('authToken', ${JSON.stringify(fixture.token)});` });
  await send('Page.navigate', { url: 'http://127.0.0.1:5184/admin' });
  await loaded();
  assert.equal(await metric(0), '11'); assert.equal(await metric(2), '1'); assert.equal(await metric(3), '2');
  assert.equal(await evaluate("document.querySelector('.cause-analytics [id$=\"-period\"]').value"), 'all');
  assert.ok(await evaluate("document.querySelector('.mayor-scope-note')?.textContent.includes('1 total · 0 completed · 1 awaiting burial')"));
  assert.ok(await evaluate("document.querySelector('.ca-scope-note').textContent.includes('independent of the cemetery selector')"));
  assert.equal(await evaluate("document.querySelectorAll('.cause-analytics .ca-chart-grid > article').length"), 4);
  await evaluate("document.querySelector('.cause-analytics').scrollIntoView({block:'start'})");
  await screenshot('analytics-desktop');

  // A rolling decade is accepted, summarized yearly by default, and can be
  // inspected monthly without losing records or overflowing the page.
  await choose('period', 'last10'); await apply(); assert.equal(await metric(0), '10');
  await wait("document.querySelector('.cause-analytics .mayor-line-card h3')?.textContent === 'Yearly cause-of-death trend'");
  assert.equal(await evaluate("document.querySelectorAll('.cause-analytics .mayor-month-target').length"), 11);
  await evaluate("document.querySelector('.ca-monthly-data').open=true");
  assert.equal(await evaluate("document.querySelectorAll('.cause-analytics > .ca-monthly-data tbody tr').length"), 121);
  await evaluate("document.querySelector('.ca-chart-grid').scrollIntoView({block:'start'})");
  await screenshot('analytics-ten-years-yearly-desktop');
  await click('.ca-trend-controls button', 'Monthly');
  await wait("document.querySelectorAll('.cause-analytics .mayor-month-target').length === 121");
  assert.equal(await metric(0), '10');
  assert.ok(await evaluate("(() => {const node=document.querySelector('.cause-analytics .mayor-line-scroll');return node.scrollWidth>node.clientWidth;})()"));
  await wait("(() => {const node=document.querySelector('.cause-analytics .mayor-line-scroll');return node.scrollWidth-node.clientWidth-node.scrollLeft<2;})()");
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('.ca-chart-grid').scrollIntoView({block:'start'})");
  await evaluate("(() => {const node=document.querySelector('.cause-analytics .mayor-line-scroll');node.scrollLeft=node.scrollWidth;})()");
  await screenshot('analytics-ten-years-monthly-mobile');
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 2"), 'Decade chart overflows the mobile page.');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await input('from', `${fixture.year - 11}-01-01`); await input('to', fixture.as_of);
  await click('.ca-filter-form button', 'Apply filters');
  assert.ok(await evaluate("document.querySelector('.ca-filter-form [role=alert]')?.textContent.includes('10 years')"));
  await choose('period', String(fixture.year)); await apply(); assert.equal(await metric(0), '8');
  await evaluate("document.querySelector('.ca-monthly-data').open=false");
  await choose('period', 'all'); await apply(); assert.equal(await metric(0), '11');
  await choose('period', String(fixture.year)); await apply(); assert.equal(await metric(0), '8');
  console.log('PASS: all recorded years, ten-year range, yearly/monthly switching, complete monthly table, range limit and mobile scrolling.');

  // The existing interactive line chart remains keyboard operable with the new cause series.
  await evaluate("document.querySelector('.cause-analytics .mayor-month-target:last-child')?.focus(); document.querySelectorAll('.cause-analytics .mayor-month-target')[1].focus()");
  const before = await evaluate("document.querySelector('.cause-analytics .mayor-line-readout strong').textContent");
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  assert.notEqual(await evaluate("document.querySelector('.cause-analytics .mayor-line-readout strong').textContent"), before);

  await choose('cause', 'diabetes mellitus'); await choose('age', '60'); await choose('sex', 'F');
  assert.equal(await metric(0), '8', 'Draft filters changed the charts before Apply.');
  await apply(); assert.equal(await metric(0), '2');
  assert.equal(await metric(2), '1'); assert.equal(await metric(3), '1');
  assert.ok(await evaluate("[...document.querySelectorAll('.ca-sex-row > span')].every(node=>node.textContent==='Female')"));
  await choose('sex', 'M'); await apply(); assert.equal(await metric(0), '0');
  assert.ok(await evaluate("document.querySelector('.ca-empty-notice').textContent.includes('No staff-confirmed')"));

  await choose('cause', ''); await choose('age', 'all'); await choose('sex', 'all'); await choose('period', String(fixture.year - 1));
  await apply(); assert.equal(await metric(0), '1');
  assert.equal(await evaluate("document.querySelector('.cause-analytics [id$=\"-to\"]').value"), `${fixture.year - 1}-12-31`);
  await choose('period', String(fixture.year)); await apply(); assert.equal(await metric(0), '8');
  await input('from', fixture.as_of); await input('to', `${fixture.year}-01-01`);
  await click('.ca-filter-form button', 'Apply filters');
  assert.ok(await evaluate("document.querySelector('.ca-filter-form [role=alert]')?.textContent.includes('Start date')"));
  await choose('period', String(fixture.year)); await apply();
  console.log('PASS: real aggregates, shared filters, prior year, empty state, date validation and chart keyboard controls.');

  // An application accepted now with an earlier death belongs in that death
  // year. Leaving the dashboard must stop updates, and returning fetches anew.
  await choose('period', String(fixture.year - 2)); await apply(); assert.equal(await metric(0), '1');
  assert.ok(await evaluate("document.querySelector('.ca-chart-grid').textContent.includes('EXAMPLE HISTORICAL CONDITION')"));
  assert.ok(await evaluate("document.querySelector('.ca-filter-form').textContent.includes('Death year / period')"));
  await click('.mayor-sidebar button', 'Applications');
  await wait("document.querySelector('#panel-approvals')?.classList.contains('active')");
  const analyticsCount = () => requests.filter(url => url.includes('cause-of-death-analytics/?')).length;
  const requestsWhileHidden = analyticsCount();
  await delay(16000);
  assert.equal(analyticsCount(), requestsWhileHidden, 'Hidden dashboard continued polling.');
  const changedHistorical = await fetch(`http://127.0.0.1:8021/api/burial-documents/${fixture.older_id}/confirm-cause-of-death/`, {
    method: 'POST', headers: { Authorization: 'Token ' + fixture.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_version: fixture.older_version, cause_of_death: 'Updated historical condition' }),
  });
  assert.equal(changedHistorical.status, 200);
  await click('.mayor-sidebar button', 'Executive Dashboard'); await loaded();
  await wait("document.querySelector('.ca-chart-grid').textContent.includes('UPDATED HISTORICAL CONDITION')");
  assert.equal(await evaluate("document.querySelector('.cause-analytics [id$=\"-period\"]').value"), String(fixture.year - 2));
  await choose('period', String(fixture.year)); await apply(); assert.equal(await metric(0), '8');

  // Confirm outside the browser tab: polling must update the charts without a
  // Refresh click, including the separate pending-confirmation count.
  const confirmed = await fetch(`http://127.0.0.1:8021/api/burial-documents/${fixture.suggestion_id}/confirm-cause-of-death/`, {
    method: 'POST', headers: { Authorization: 'Token ' + fixture.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_version: fixture.suggestion_version, cause_of_death: 'Diabetes mellitus' }),
  });
  assert.equal(confirmed.status, 200);
  await wait("document.querySelectorAll('.ca-summary article > strong')[0]?.textContent === '9'");
  assert.equal(await metric(0), '9'); assert.equal(await metric(2), '0');
  console.log('PASS: earlier death-year inclusion, paused hidden updates, return-to-dashboard refresh and automatic polling after confirmation.');

  // Background failures keep labelled last-known data; a manual load failure
  // has its own error state. Neither failure invents an empty successful chart.
  await send('Fetch.enable', { patterns: [{ urlPattern: '*cause-of-death-analytics*', requestStage: 'Request' }] });
  await evaluate("window.dispatchEvent(new Event('gravetrak_cause_analytics_updated'))");
  await wait("document.querySelector('.ca-stale-note')?.textContent.includes('Analytics temporarily unavailable')");
  assert.equal(await metric(0), '9');
  await send('Fetch.disable'); await click('.ca-stale-note button', 'Retry update'); await loaded();
  assert.equal(await metric(0), '9');

  await send('Fetch.enable', { patterns: [{ urlPattern: '*cause-of-death-analytics*', requestStage: 'Request' }] });
  await click('.ca-section-header button', 'Refresh analytics');
  await wait("document.querySelector('.ca-load-state[role=alert]')?.textContent.includes('Analytics temporarily unavailable')");
  assert.equal(await evaluate("document.querySelector('.ca-summary') === null"), true, 'An API failure displayed stale counts.');
  await send('Fetch.disable'); await click('.ca-load-state button', 'Retry analytics'); await loaded();
  assert.equal(await metric(0), '9');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('.cause-analytics').scrollIntoView({block:'start'})");
  await screenshot('analytics-mobile-filters');
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 2"), 'Mobile page overflows horizontally.');
  assert.ok(await evaluate("(() => { const r=document.querySelector('.ca-filter-form').getBoundingClientRect(); return r.width<=innerWidth && r.x>=0 && r.right<=innerWidth+1; })()"), 'Mobile filters overflow.');
  await evaluate("document.querySelector('.ca-chart-grid').scrollIntoView({block:'start'})");
  await screenshot('analytics-mobile-charts');
  await evaluate("document.querySelector('.ca-monthly-data').open=true");
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 2"), 'Monthly table overflows the page.');
  assert.equal(exceptions.length, 0, exceptions.join('\n'));
  assert.ok(requests.some(url => url.includes('cause-of-death-analytics/?') && url.includes('sex=F')));
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ aggregate_counts: true, shared_filters: true, historical_year: true,
    confirmation_refresh: true, ten_year_range: true, trend_interval_switch: true, long_monthly_scroll: true,
    automatic_updates: true, hidden_updates_paused: true, return_refresh: true,
    old_death_year: true, background_error: true, error_retry: true, keyboard_chart: true, mobile_layout: true, runtime_exceptions: exceptions.length }, null, 2));
  console.log('PASS: staff confirmation updates, error/retry without false zeros, desktop/mobile charts and monthly data table.');
} catch (error) { console.error(error); process.exitCode = 1; }
finally { socket?.close(); chrome?.kill(); api?.kill(); server?.close(); }
})();
