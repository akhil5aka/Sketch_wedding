// Web Worker: turns one photo into a full-resolution WebP plus smaller WebP previews,
// off the main thread so the page stays responsive while 200 photos convert.
//
// In:  { id, file, widths: number[], quality, previewQuality, retryQuality, retryRatio, maxEdge }
//      If the WebP comes out at retryRatio (0.9) of the original's size or more, it is encoded
//      again at retryQuality and the smaller one is kept. maxEdge caps the long side (px).
// Out: { id, ok: true, webp: Blob, width, height, variants: [{ w, blob }] }
//   or { id, ok: false, reason: 'decode' | 'webp' | 'unsupported' | 'error', error }
// Any failure means "let the server convert this one instead".

const MAX_SIDE = 16383; // WebP can't be larger than this on either side

function fail(reason, message) {
  const e = new Error(message);
  e.reason = reason;
  return e;
}

/** Frees a canvas's pixel memory right away instead of waiting for GC. */
function release(canvas) {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function resize(src, w, h) {
  const out = new OffscreenCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return out;
}

async function convert({ file, widths = [], quality = 0.82, previewQuality = 0.82, retryQuality, retryRatio = 0.9, maxEdge = MAX_SIDE }) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    throw fail('unsupported', "This browser can't convert photos");
  }
  let bmp;
  try {
    // EXIF orientation applied, so portrait photos stay portrait.
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw fail('decode', "The browser can't read this file type");
  }

  let full;
  let W;
  let H;
  try {
    const edge = Math.min(MAX_SIDE, maxEdge > 0 ? maxEdge : MAX_SIDE);
    const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height));
    W = Math.max(1, Math.round(bmp.width * scale));
    H = Math.max(1, Math.round(bmp.height * scale));
    full = new OffscreenCanvas(W, H);
    const ctx = full.getContext('2d');
    if (!ctx) throw fail('unsupported', "This browser can't convert photos");
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, W, H);
  } catch (e) {
    release(full);
    throw e.reason ? e : fail('error', e.message || 'Not enough memory to convert this photo');
  } finally {
    bmp.close(); // the decoded bitmap is as big as the canvas: drop it now
  }

  let src = full;
  try {
    let webp = await full.convertToBlob({ type: 'image/webp', quality });
    // Browsers without a WebP encoder (older Safari) silently return PNG.
    if (webp.type !== 'image/webp') throw fail('webp', "This browser can't make WebP files");
    // An already well-compressed JPEG can come out no smaller as WebP: try once more a bit lower.
    if (retryQuality >= 0 && retryQuality < quality && webp.size >= file.size * retryRatio) {
      const again = await full.convertToBlob({ type: 'image/webp', quality: retryQuality });
      if (again.type === 'image/webp' && again.size < webp.size) webp = again;
    }

    // Previews by width (height proportional), only when smaller than the photo, largest first so
    // each one is made from the previous (sharper and cheaper). Big ratios step down by halves.
    const sizes = [...new Set(widths)].filter((w) => w > 0 && w < W).sort((a, b) => b - a);
    const variants = [];
    for (const w of sizes) {
      while (src.width / 2 > w) {
        const half = resize(src, Math.round(src.width / 2), Math.max(1, Math.round(src.height / 2)));
        release(src);
        src = half;
      }
      const out = resize(src, w, Math.max(1, Math.round((H * w) / W)));
      release(src);
      src = out;
      const blob = await out.convertToBlob({ type: 'image/webp', quality: previewQuality });
      if (blob.type !== 'image/webp') throw fail('webp', "This browser can't make WebP files");
      variants.push({ w, blob });
    }
    return { webp, variants, width: W, height: H };
  } catch (e) {
    throw e.reason ? e : fail('error', e.message || 'Not enough memory to convert this photo');
  } finally {
    release(src);
    release(full);
  }
}

self.onmessage = async (ev) => {
  const { id } = ev.data;
  try {
    const out = await convert(ev.data);
    self.postMessage({ id, ok: true, ...out });
  } catch (e) {
    self.postMessage({ id, ok: false, reason: e.reason || 'error', error: e.message || String(e) });
  }
};
