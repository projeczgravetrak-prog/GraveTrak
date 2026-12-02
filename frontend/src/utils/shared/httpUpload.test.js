import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchWithUploadProgress } from './http.js';

test('upload progress reports transfer before waiting for the server response', async t => {
  const headers = {};
  const form = new FormData();
  const progress = [];
  class FakeUpload {
    upload = {};
    status = 201;
    statusText = 'Created';
    responseText = '{"application_id":"BUR-TEST"}';
    open(method, url) {
      assert.equal(method, 'POST');
      assert.equal(url, '/test-upload');
    }
    setRequestHeader(name, value) { headers[name] = value; }
    send(body) {
      assert.equal(body, form);
      this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
      this.upload.onload();
      assert.equal(this.withCredentials, true);
      this.onload();
      this.onloadend();
    }
  }
  const original = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = FakeUpload;
  t.after(() => {
    if (original === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = original;
  });
  const response = await fetchWithUploadProgress('/test-upload', {
    method: 'POST', headers: { Authorization: 'test' }, credentials: 'include', body: form,
  }, (...state) => progress.push(state));
  assert.equal(headers.Authorization, 'test');
  assert.deepEqual(progress, [['uploading', 50], ['saving', null]]);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { application_id: 'BUR-TEST' });
});
