// Limits apply to the decoded stream, not just Content-Length. One deadline
// covers headers and body. Provider-specific status mapping stays in services.
async function fetchBoundedJson(url, { maxBytes, timeoutMs = 8000, headers,
  checkStatus = response => { if (!response.ok) throw new Error('Provider unavailable'); },
  fetchImpl = globalThis.fetch, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error('Invalid response limits');
  }
  const controller = new AbortController();
  let reader, response, complete = false;
  const cancel = () => {
    try {
      const pending = reader ? reader.cancel() : response?.body?.cancel();
      Promise.resolve(pending).catch(() => {});
    } catch { /* Cleanup must not replace the controlled error. */ }
  };
  let timer;
  const deadline = new Promise((resolve, reject) => {
    timer = setTimer(() => {
      controller.abort();
      cancel();
      reject(new Error('Provider unavailable'));
    }, timeoutMs);
  });
  async function collect() {
    response = await fetchImpl(url, { signal: controller.signal, redirect: 'error', headers });
    // Discard even a late response from a transport that ignores abort.
    if (controller.signal.aborted) { cancel(); throw new Error('Provider unavailable'); }
    if (response.redirected || response.status >= 300 && response.status < 400) throw new Error('Provider unavailable');
    checkStatus(response);
    if (!response.body || typeof response.body.getReader !== 'function') throw new Error('Provider unavailable');
    const length = response.headers?.get('content-length');
    if (length !== null && length !== undefined && /^\d+$/.test(length) && Number(length) > maxBytes) {
      throw new Error('Provider unavailable');
    }
    reader = response.body.getReader();
    // Fixed storage also avoids unbounded per-chunk bookkeeping for tiny chunks.
    const buffer = Buffer.alloc(maxBytes);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (controller.signal.aborted) throw new Error('Provider unavailable');
      if (done) break;
      if (!(value instanceof Uint8Array) || value.byteLength > maxBytes - size) throw new Error('Provider unavailable');
      buffer.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)));
  }
  try {
    // A single race avoids accumulating deadline listeners for every chunk.
    const data = await Promise.race([collect(), deadline]);
    complete = true;
    return data;
  } finally {
    clearTimer(timer);
    if (!complete) { controller.abort(); cancel(); }
    if (reader) {
      try { reader.releaseLock(); } catch { /* A failed transport may already be closed. */ }
    }
  }
}

module.exports = { fetchBoundedJson };
