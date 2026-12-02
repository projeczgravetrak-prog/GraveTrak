export const invalidSession = error => error?.status === 401;

export async function timedFetch(url, options = {}, timeoutMs = 60000) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new Error('The server is taking too long to respond. Check your connection and try again.');
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

// Upload events report browser-to-server transfer only. Saving is complete
// when the backend returns a successful response.
export function fetchWithUploadProgress(url, options, onProgress) {
  return new Promise((resolve, reject) => {
    const { method, signal, headers, credentials, body } = options;
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled.', 'AbortError'));
      return;
    }
    xhr.open(method, url);
    xhr.withCredentials = credentials === 'include';
    xhr.timeout = 120000;
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = event => onProgress('uploading',
      event.lengthComputable && event.total ? Math.floor(event.loaded * 100 / event.total) : null);
    xhr.upload.onload = () => onProgress('saving', null);
    xhr.onload = () => {
      if (!xhr.status) {
        reject(new TypeError('Failed to fetch upload response.'));
        return;
      }
      const empty = [204, 205, 304].includes(xhr.status);
      resolve(new Response(empty ? null : xhr.responseText, { status: xhr.status, statusText: xhr.statusText }));
    };
    xhr.onerror = () => reject(new TypeError('Failed to fetch upload response.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled.', 'AbortError'));
    xhr.ontimeout = () => reject(new Error('The upload response timed out. Submit again to check whether it was already received.'));
    xhr.onloadend = () => signal?.removeEventListener('abort', abort);
    signal?.addEventListener('abort', abort, { once: true });
    xhr.send(body);
  });
}
