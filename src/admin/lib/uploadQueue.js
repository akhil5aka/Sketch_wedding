// Gallery upload pipeline. The photographer's browser converts each photo to WebP (in a pool of
// Web Workers) and uploads the original, the WebP and the previews straight to storage; the server
// only signs the upload targets (direct/start) and records the photos (direct/finish).
// Files the browser can't read (TIFF, HEIC, decode errors, no WebP encoder) go through the old
// POST /photos route, where the server converts them.
//
// Everything that touches the browser (XHR, Worker) is injectable so the logic runs under node.

export const MAX_BYTES = 60 * 1024 * 1024;
export const NET_CONCURRENCY = 6; // simultaneous transfers: originals + webps + previews + fallback
export const START_CHUNK = 20; // files signed per direct/start call (≤100); small so URLs stay fresh
export const FINISH_BATCH = 10;
export const FINISH_EVERY_MS = 3000;
export const RETRY_DELAYS = [1000, 3000, 8000];

/** How many photos to convert at once: big decodes need ~400 MB each. */
export function conversionConcurrency(nav = globalThis.navigator || {}) {
  const cores = nav.hardwareConcurrency || 4;
  let n = Math.max(1, Math.min(3, Math.floor(cores / 4)));
  if (nav.deviceMemory && nav.deviceMemory <= 4) n = 1;
  return n;
}

const DECODABLE_TYPE = /^image\/(jpeg|pjpeg|png|webp|avif|gif|bmp)$/i;
const DECODABLE_EXT = /\.(jpe?g|jfif|png|webp|avif|gif|bmp)$/i;
const NOT_DECODABLE_EXT = /\.(tiff?|heic|heif|dng|cr2|cr3|nef|arw|raf|orf|rw2|psd)$/i;
/** Whether Chrome/Firefox/Safari can decode this file (TIFF/HEIC/RAW can't, in Chrome). */
export function browserCanConvert(file) {
  if (NOT_DECODABLE_EXT.test(file.name || '')) return false;
  return DECODABLE_TYPE.test(file.type || '') || (!file.type && DECODABLE_EXT.test(file.name || ''));
}

/** Retry network errors, 5xx, 408 and 429; never other 4xx. */
export const retryable = (status) => status === 0 || status === 408 || status === 429 || status >= 500;

export function abortError() {
  const e = new Error('Cancelled');
  e.name = 'AbortError';
  return e;
}
export const isAbort = (e) => e?.name === 'AbortError';

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(t);
      reject(abortError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Concurrency limiter; lower priority number runs first, FIFO within a priority. */
export function createLimiter(max) {
  let active = 0;
  let seq = 0;
  const queue = [];
  function pump() {
    while (active < max && queue.length) {
      const job = queue.shift();
      job.detach();
      active++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => {
          active--;
          pump();
        });
    }
  }
  return {
    run(fn, { priority = 0, signal } = {}) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(abortError());
        const job = { fn, priority, seq: seq++, resolve, reject, detach: () => {} };
        if (signal) {
          const onAbort = () => {
            const i = queue.indexOf(job);
            if (i >= 0) {
              queue.splice(i, 1);
              reject(abortError());
            }
          };
          signal.addEventListener('abort', onAbort, { once: true });
          job.detach = () => signal.removeEventListener('abort', onAbort);
        }
        let i = queue.length;
        while (i > 0 && queue[i - 1].priority > priority) i--;
        queue.splice(i, 0, job);
        pump();
      });
    },
    setMax(n) {
      max = n;
      pump();
    },
    get active() {
      return active;
    },
    get pending() {
      return queue.length;
    },
  };
}

/** Pool of image workers reused across files. convert() resolves the worker's result or rejects
 *  with err.reason set ('decode' | 'webp' | 'unsupported' | 'crash' | 'error'). */
export function createWorkerPool(size, makeWorker) {
  const idle = [];
  const queue = [];
  let total = 0;
  let active = 0;
  let seq = 0;
  let dead = false;

  function pump() {
    while (!dead && queue.length && (idle.length || total < size)) {
      const job = queue.shift();
      job.detach();
      let w = idle.pop();
      if (!w) {
        w = makeWorker();
        total++;
      }
      exec(w, job);
    }
  }
  function exec(w, job) {
    const id = ++seq;
    active++;
    let settled = false;
    const done = (keep) => {
      settled = true;
      active--;
      w.onmessage = w.onerror = w.onmessageerror = null;
      job.signal?.removeEventListener('abort', onAbort);
      if (keep && !dead) idle.push(w);
      else {
        w.terminate();
        total--;
      }
      pump();
    };
    const failWith = (reason, message) => Object.assign(new Error(message), { reason });
    function onAbort() {
      if (settled) return;
      done(false); // kill the worker: frees its decoded image immediately
      job.reject(abortError());
    }
    w.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.id !== id || settled) return;
      done(true);
      if (d.ok) job.resolve(d);
      else job.reject(failWith(d.reason || 'error', d.error || 'Conversion failed'));
    };
    w.onerror = (ev) => {
      ev?.preventDefault?.();
      if (settled) return;
      done(false);
      job.reject(failWith('crash', 'The browser ran out of memory converting this photo'));
    };
    w.onmessageerror = w.onerror;
    job.signal?.addEventListener('abort', onAbort, { once: true });
    w.postMessage({ id, file: job.file, ...job.opts });
  }

  return {
    convert(file, opts, signal) {
      return new Promise((resolve, reject) => {
        if (dead || signal?.aborted) return reject(abortError());
        const job = { file, opts, signal, resolve, reject, detach: () => {} };
        if (signal) {
          const onAbort = () => {
            const i = queue.indexOf(job);
            if (i >= 0) {
              queue.splice(i, 1);
              reject(abortError());
            }
          };
          signal.addEventListener('abort', onAbort, { once: true });
          job.detach = () => signal.removeEventListener('abort', onAbort);
        }
        queue.push(job);
        pump();
      });
    },
    terminate() {
      dead = true;
      for (const job of queue.splice(0)) job.reject(abortError());
      for (const w of idle.splice(0)) {
        w.terminate();
        total--;
      }
    },
    get active() {
      return active;
    },
  };
}

const sameOrigin = (url) =>
  (url.startsWith('/') && !url.startsWith('//')) || (typeof location !== 'undefined' && url.startsWith(location.origin + '/'));

function parse(xhr) {
  try {
    return JSON.parse(xhr.responseText);
  } catch {
    return null;
  }
}

/** Sends a Blob to a signed target. Resolves { status, data, text }; never rejects. */
export function xhrSend(target, blob, { signal, onProgress, filename } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ status: 0, aborted: true });
    const xhr = new XMLHttpRequest();
    const method = String(target.method || 'PUT').toUpperCase() === 'POST' ? 'POST' : 'PUT';
    xhr.open(method, target.url);
    // Never send our session cookie to storage on another origin.
    xhr.withCredentials = sameOrigin(target.url);
    for (const [k, v] of Object.entries(target.headers || {})) {
      try {
        xhr.setRequestHeader(k, v);
      } catch {
        /* forbidden header (e.g. Content-Length): the browser sets it */
      }
    }
    let body = blob;
    if (method === 'POST') {
      body = new FormData();
      for (const [k, v] of Object.entries(target.fields || {})) body.append(k, v);
      body.append('file', blob, filename || blob.name || 'file');
    }
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const end = (res) => {
      signal?.removeEventListener('abort', onAbort);
      resolve(res);
    };
    xhr.upload.onprogress = (e) => onProgress?.(e.lengthComputable ? Math.min(blob.size, e.loaded) : 0);
    xhr.onload = () => end({ status: xhr.status, data: parse(xhr), text: xhr.responseText });
    xhr.onerror = xhr.ontimeout = () => end({ status: 0 });
    xhr.onabort = () => end({ status: 0, aborted: true });
    xhr.send(body);
  });
}

/** The old route: the server receives the file and converts it. Resolves { status, data, uploaded }. */
export function xhrFallback(galleryId, file, { signal, onProgress } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ status: 0, aborted: true });
    const xhr = new XMLHttpRequest();
    let uploaded = false;
    xhr.open('POST', `/api/admin/galleries/${galleryId}/photos`);
    xhr.withCredentials = true;
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const end = (res) => {
      signal?.removeEventListener('abort', onAbort);
      resolve({ ...res, uploaded });
    };
    xhr.upload.onprogress = (e) => onProgress?.(e.lengthComputable ? Math.min(file.size, e.loaded) : 0);
    xhr.upload.onload = () => {
      uploaded = true;
      onProgress?.(file.size);
    };
    xhr.onload = () => end({ status: xhr.status, data: parse(xhr) });
    xhr.onerror = xhr.ontimeout = () => end({ status: 0 });
    xhr.onabort = () => end({ status: 0, aborted: true });
    const form = new FormData();
    form.append('files', file);
    xhr.send(form);
  });
}

export function defaultMakeWorker() {
  return new Worker(new URL('./imageWorker.js', import.meta.url), { type: 'module' });
}

/** Human-readable reason from a failed transfer response (JSON error, S3/R2 XML <Message>, status). */
export function describeFailure(res, what = 'Upload') {
  if (!res || res.status === 0) return `${what} failed: network error`;
  const msg = res.data?.error?.message || res.data?.error || res.data?.message || /<Message>([^<]+)<\/Message>/.exec(res.text || '')?.[1];
  return `${what} failed (HTTP ${res.status})${typeof msg === 'string' && msg ? `: ${msg}` : ''}`;
}

const webpName = (name, suffix = '') => name.replace(/\.[^.]+$/, '') + suffix + '.webp';

/**
 * Uploads `files` to a gallery. Returns { promise, cancel }.
 * promise resolves { done, failed: [{ file, name, error }], server, cancelled }.
 * onUpdate(snapshot) gets throttled progress; onCreated(photos) gets photos as they're saved.
 */
export function runUpload({
  galleryId,
  files,
  api,
  onUpdate = () => {},
  onCreated = () => {},
  sendTarget = xhrSend,
  sendFallback = xhrFallback,
  makeWorker = defaultMakeWorker,
  convConcurrency = conversionConcurrency(),
  netConcurrency = NET_CONCURRENCY,
  delays = RETRY_DELAYS,
  finishEveryMs = FINISH_EVERY_MS,
  throttleMs = 250,
  now = () => Date.now(),
  workersSupported = typeof Worker !== 'undefined',
}) {
  const ctl = new AbortController();
  const signal = ctl.signal;
  const net = createLimiter(netConcurrency);
  const fallbackLimit = createLimiter(2);
  const ahead = createLimiter(Math.max(2, convConcurrency * 2)); // files with blobs not yet uploaded
  const inFlight = createLimiter(Math.max(8, convConcurrency * 4)); // files with signed targets in use
  let pool = null;

  const entries = [...files].map((file) => ({
    file,
    name: file.name,
    state: 'queued',
    error: null,
    note: null,
    sent: {},
    expect: file.size,
  }));

  // ---- progress ----
  const samples = [];
  let lastEmit = 0;
  let emitTimer = null;
  function snapshot() {
    let bytesSent = 0;
    let bytesTotal = 0;
    const count = { done: 0, failed: 0 };
    for (const e of entries) {
      const s = Object.values(e.sent).reduce((a, b) => a + b, 0);
      bytesSent += s;
      bytesTotal += e.state === 'failed' || e.state === 'cancelled' ? s : Math.max(e.expect, s);
      if (e.state === 'done') count.done++;
      if (e.state === 'failed') count.failed++;
    }
    const t = now();
    samples.push([t, bytesSent]);
    while (samples.length > 2 && t - samples[0][0] > 8000) samples.shift();
    const [t0, b0] = samples[0];
    const speed = t - t0 >= 1000 ? Math.max(0, (bytesSent - b0) / ((t - t0) / 1000)) : 0;
    const left = Math.max(0, bytesTotal - bytesSent);
    return {
      total: entries.length,
      done: count.done,
      failed: count.failed,
      converting: pool ? pool.active : 0,
      uploading: net.active,
      bytesSent,
      bytesTotal: Math.max(1, bytesTotal),
      speed,
      eta: speed > 0 ? left / speed : null,
      cancelling: signal.aborted,
    };
  }
  function emit(force) {
    const t = now();
    if (force || t - lastEmit >= throttleMs) {
      clearTimeout(emitTimer);
      emitTimer = null;
      lastEmit = t;
      onUpdate(snapshot());
    } else if (!emitTimer) {
      emitTimer = setTimeout(() => emit(true), throttleMs - (t - lastEmit));
    }
  }

  const fail = (e, error) => {
    e.state = 'failed';
    e.error = error;
    emit();
  };

  // ---- one transfer, retried ----
  async function sendWithRetry(e, key, target, blob, { priority, signal: sig, filename }) {
    for (let attempt = 0; ; attempt++) {
      const res = await net.run(
        () =>
          sendTarget(target, blob, {
            signal: sig,
            filename,
            onProgress: (b) => {
              e.sent[key] = b;
              emit();
            },
          }),
        { priority, signal: sig },
      );
      if (res.status >= 200 && res.status < 300) {
        e.sent[key] = blob.size;
        emit();
        return res;
      }
      if (sig.aborted || res.aborted) throw abortError();
      if (!retryable(res.status) || attempt >= delays.length) throw new Error(describeFailure(res));
      e.sent[key] = 0;
      await sleep(delays[attempt], sig);
    }
  }

  async function apiWithRetry(path, body) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await api(path, { method: 'POST', body });
      } catch (err) {
        const status = err.status || 0;
        if (!retryable(status) || attempt >= delays.length) throw err;
        await sleep(delays[attempt]);
      }
    }
  }

  // ---- direct/start, lazily in chunks ----
  let direct = [];
  const chunks = new Map();
  function chunk(c) {
    if (!chunks.has(c)) {
      const slice = direct.slice(c * START_CHUNK, (c + 1) * START_CHUNK);
      const p = apiWithRetry(`/admin/galleries/${galleryId}/direct/start`, {
        files: slice.map((e) => ({ name: e.file.name, type: e.file.type || 'application/octet-stream', size: e.file.size })),
      });
      p.catch(() => {});
      chunks.set(c, p);
    }
    return chunks.get(c);
  }
  async function targetFor(k) {
    const c = Math.floor(k / START_CHUNK);
    // Sign the next chunk while this one uploads.
    if (k % START_CHUNK >= START_CHUNK / 2 && (c + 1) * START_CHUNK < direct.length) chunk(c + 1);
    const res = await chunk(c);
    return { res, item: res?.items?.[k % START_CHUNK] };
  }

  // ---- direct/finish, batched ----
  const pendingFinish = [];
  let finishTimer = null;
  let finishChain = Promise.resolve();
  function queueFinish(e, payload) {
    e.state = 'saving';
    pendingFinish.push({ e, payload });
    if (pendingFinish.length >= FINISH_BATCH) flush();
    else if (!finishTimer) finishTimer = setTimeout(flush, finishEveryMs);
  }
  function flush() {
    clearTimeout(finishTimer);
    finishTimer = null;
    while (pendingFinish.length) {
      const batch = pendingFinish.splice(0, 100);
      finishChain = finishChain.then(() => doFinish(batch));
    }
    return finishChain;
  }
  async function doFinish(batch) {
    try {
      const out = await apiWithRetry(`/admin/galleries/${galleryId}/direct/finish`, { items: batch.map((b) => b.payload) });
      const failedIds = new Map((out?.failed || []).map((f) => [f.uploadId, f.error || 'Could not be saved']));
      for (const { e, payload } of batch) {
        if (failedIds.has(payload.uploadId)) fail(e, failedIds.get(payload.uploadId));
        else e.state = 'done';
      }
      if (out?.created?.length) onCreated(out.created);
    } catch (err) {
      for (const { e } of batch) fail(e, `Uploaded but not saved: ${err.message}`);
    }
    emit(true);
  }

  // ---- fallback: the server converts ----
  async function runFallback(e, note) {
    e.note = note || null;
    e.sent = {};
    e.expect = e.file.size;
    e.state = 'uploading';
    emit();
    await fallbackLimit.run(async () => {
      for (let attempt = 0; ; attempt++) {
        const res = await net.run(
          () =>
            sendFallback(galleryId, e.file, {
              signal,
              onProgress: (b) => {
                e.sent.f = b;
                emit();
              },
            }),
          { priority: 1, signal },
        );
        if (signal.aborted || res.aborted) throw abortError();
        if (res.status >= 200 && res.status < 300 && res.data) {
          const created = res.data.created || [];
          if (created.length) {
            e.state = 'done';
            onCreated(created);
          } else fail(e, res.data.error || "The server couldn't process this file");
          emit(true);
          return;
        }
        // Don't resend once the server has the whole file (it may have saved it).
        const again = (res.status === 0 && !res.uploaded) || res.status === 429 || res.status === 503;
        if (!again || attempt >= delays.length) {
          if (res.status === 413) throw new Error('Over 60 MB');
          throw new Error(res.data?.error || describeFailure(res));
        }
        e.sent.f = 0;
        await sleep(delays[attempt], signal);
      }
    }, { signal });
  }

  // ---- direct pipeline for one file ----
  async function runDirect(e, k) {
    const { res, item } = await targetFor(k);
    if (res.mode === 'server') return { fallback: null };
    if (!item) throw new Error('The server gave no upload target');
    if (item.error) throw new Error(item.error);
    e.state = 'uploading';
    e.expect = Math.round(e.file.size * 1.6); // guess until the WebP exists
    const fileCtl = new AbortController();
    const kill = () => fileCtl.abort();
    signal.addEventListener('abort', kill, { once: true });
    const sig = fileCtl.signal;
    let origErr = null;
    try {
      // The original needs no conversion: start it right away (lower priority than ready WebPs
      // so converted blobs leave memory first).
      const origP = sendWithRetry(e, 'o', item.original, e.file, { priority: 1, signal: sig, filename: e.file.name }).catch((err) => {
        origErr = err;
        fileCtl.abort();
        throw err;
      });
      origP.catch(() => {});

      let fallbackReason = null;
      const derived = ahead.run(async () => {
        let r;
        try {
          r = await pool.convert(e.file, {
            widths: res.variantWidths || [],
            quality: res.webpQuality ?? 0.82,
            previewQuality: res.previewQuality ?? 0.82,
            retryQuality: res.webpRetryQuality,
            retryRatio: res.webpRetryRatio ?? 0.9,
            maxEdge: res.maxEdge,
          }, sig);
        } catch (err) {
          if (isAbort(err)) throw err;
          fallbackReason = err.message;
          return null;
        }
        const targets = new Map((item.variants || []).map((v) => [v.w, v.target]));
        const variants = r.variants.filter((v) => targets.has(v.w));
        e.expect = e.file.size + r.webp.size + variants.reduce((n, v) => n + v.blob.size, 0);
        emit();
        await Promise.all([
          sendWithRetry(e, 'w', item.webp, r.webp, { priority: 0, signal: sig, filename: webpName(e.file.name) }),
          ...variants.map((v) => sendWithRetry(e, `v${v.w}`, targets.get(v.w), v.blob, { priority: 0, signal: sig, filename: webpName(e.file.name, `-${v.w}`) })),
        ]);
        return { width: r.width, height: r.height, webpSize: r.webp.size, variants: variants.map((v) => v.w) };
      }, { signal: sig });

      let meta;
      try {
        meta = await derived;
      } catch (err) {
        fileCtl.abort();
        await origP.catch(() => {});
        if (signal.aborted) throw abortError();
        throw origErr && !isAbort(origErr) ? origErr : err;
      }
      if (meta === null) {
        fileCtl.abort(); // stop the original: the fallback route sends it again
        await origP.catch(() => {});
        if (signal.aborted) throw abortError();
        return { fallback: `Converted on the server (${fallbackReason})` };
      }
      await origP;
      queueFinish(e, { uploadId: item.uploadId, ...meta });
      return null;
    } finally {
      signal.removeEventListener('abort', kill);
    }
  }

  function settle(e, p) {
    return p.catch((err) => {
      if (isAbort(err) || signal.aborted) {
        if (e.state !== 'done' && e.state !== 'saving') {
          e.state = 'cancelled';
          e.error = 'Cancelled';
        }
      } else fail(e, err.message || 'Upload failed');
    });
  }

  async function main() {
    const fallback = [];
    for (const e of entries) {
      if (e.file.size > MAX_BYTES) fail(e, 'Over 60 MB');
      else if (workersSupported && browserCanConvert(e.file)) direct.push(e);
      else fallback.push(e);
    }
    emit(true);
    for (const e of fallback) e.note = 'Converted on the server (the browser can’t read this file type)';

    if (direct.length) {
      try {
        const first = await chunk(0);
        if (first?.mode === 'server') {
          fallback.push(...direct.map((e) => Object.assign(e, { note: null })));
          direct = [];
          fallbackLimit.setMax(4);
        }
      } catch (err) {
        if (err.status === 404) {
          // Server without direct uploads yet: everything the old way.
          fallback.push(...direct);
          direct = [];
          fallbackLimit.setMax(4);
        } else {
          for (const e of direct) fail(e, err.message || 'Could not start the upload');
          direct = [];
        }
      }
    }
    if (direct.length) pool = createWorkerPool(Math.max(1, convConcurrency), makeWorker);

    const tasks = [
      ...fallback.map((e) => settle(e, runFallback(e, e.note))),
      ...direct.map((e, k) =>
        settle(
          e,
          inFlight.run(() => runDirect(e, k), { signal }).then((r) => (r ? runFallback(e, r.fallback) : undefined)),
        ),
      ),
    ];
    await Promise.all(tasks);
    await flush();
    pool?.terminate();
    clearTimeout(emitTimer);
    onUpdate(snapshot());

    const failed = entries.filter((e) => e.state === 'failed' || e.state === 'cancelled').map((e) => ({ file: e.file, name: e.name, error: e.error }));
    return {
      done: entries.filter((e) => e.state === 'done').length,
      failed,
      server: entries.filter((e) => e.state === 'done' && e.note).length,
      cancelled: signal.aborted,
    };
  }

  return {
    promise: main(),
    cancel() {
      if (signal.aborted) return;
      ctl.abort();
      pool?.terminate();
      emit(true);
    },
  };
}
