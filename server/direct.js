// Direct gallery uploads: the photographer's browser makes the WebP + preview
// sizes itself and uploads every file straight to storage, in parallel. The
// server only hands out signed upload targets (`start`) and records the photos
// (`finish`), so big batches never pass through (or wait on) this server.
//
//   POST /galleries/:id/direct/start   { files: [{ name, type, size }] }
//   POST /galleries/:id/direct/finish  { items: [{ uploadId, width, height, webpSize, variants: [w] }] }
//   PUT  /direct-put/:token            raw body (local disk driver only)
//
// An uploadId is a signed, stateless token (survives restarts) naming the
// gallery and the storage keys chosen for that file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { db, save, UPLOAD_DIR } from './db.js';
import { assertCanStore } from './storage.js';
import { signKey, verifyKey } from './auth.js';
import { galleryStorage, photoRecord, niceName, galleryAdminPhoto, mapLimit, PREVIEW_WIDTHS, ORIGINALS_DIR, WEBP_QUALITY, WEBP_RETRY_QUALITY, WEBP_RETRY_RATIO, PREVIEW_QUALITY, GALLERY_MAX_EDGE } from './media.js';
import { S3, s3Url, s3Head, s3PublicUrl } from './s3.js';
import { CLOUDINARY_FOLDER, cloudinaryMaxBytes, cloudinaryDirectTarget, cloudinaryImageUrl } from './cloudinary.js';

const MB = 1024 * 1024;
const TOKEN_TTL_S = 24 * 60 * 60;
const TARGET_TTL_S = 12 * 60 * 60;
const MAX_PER_CALL = 100;
// Largest original accepted (S3 / Blob / local disk). The local driver's PUT route uses the same cap.
const MAX_BYTES = Math.max(1, Number(process.env.GALLERY_MAX_MB) || 80) * MB;
// Same encoder settings as the server path (media.js): GALLERY_WEBP_QUALITY, GALLERY_MAX_EDGE.
const ENCODE = {
  webpQuality: WEBP_QUALITY / 100,
  webpRetryQuality: WEBP_RETRY_QUALITY / 100,
  webpRetryRatio: WEBP_RETRY_RATIO,
  previewQuality: PREVIEW_QUALITY / 100,
  maxEdge: GALLERY_MAX_EDGE,
};

// Accepted originals: extension -> type. (RAW files cannot be converted in a browser.)
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', tif: 'image/tiff', tiff: 'image/tiff', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif' };
const EXT_OF_TYPE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/tiff': 'tif', 'image/avif': 'avif', 'image/heic': 'heic', 'image/heif': 'heif' };
const extOf = (name) => (String(name || '').match(/\.([a-z0-9]{1,5})$/i)?.[1] || '').toLowerCase();
const cleanName = (name) => String(name || '').replace(/[\\/]+/g, '_').replace(/\p{Cc}+/gu, '').trim().slice(0, 200);
const rand = () => `${Date.now().toString(36)}-${crypto.randomBytes(9).toString('base64url')}`;

const directEnabled = () => !/^(0|false|off|no)$/i.test(String(process.env.GALLERY_DIRECT || ''));
const variantWidthsFor = (storage) => (storage === 'cloudinary' ? [] : PREVIEW_WIDTHS);

/* ------------------------------ targets per driver ------------------------------ */

const put = (url, contentType, extra = {}) => ({ method: 'PUT', url, headers: { 'Content-Type': contentType, ...extra } });
const IMMUTABLE = { 'Cache-Control': 'public, max-age=31536000, immutable' };

const drivers = {
  s3: {
    plan(g, base, ext) {
      const webp = `g/${g.id}/${base}.webp`;
      return {
        original: { s3Key: `originals/${g.id}/${base}.${ext}`, s3Bucket: S3.privateBucket },
        webp: { s3Key: webp, s3Bucket: S3.bucket },
        variants: PREVIEW_WIDTHS.map((w) => ({ w, s3Key: `g/${g.id}/${base}_w${w}.webp`, s3Bucket: S3.bucket })),
      };
    },
    target: (ref, type, isPublic) => put(s3Url('PUT', ref.s3Bucket, ref.s3Key, { expires: TARGET_TTL_S }), type, isPublic ? IMMUTABLE : {}),
    publicUrl: (ref) => s3PublicUrl(ref.s3Key),
    async stat(ref) {
      const h = await s3Head(ref.s3Bucket, ref.s3Key);
      return h && { size: h.size };
    },
  },
  cloudinary: {
    plan(g, base, ext) {
      return {
        original: { cloudinaryId: `${CLOUDINARY_FOLDER}/originals/${g.id}/${base}.${ext}` },
        webp: { cloudinaryId: `${CLOUDINARY_FOLDER}/g/${g.id}/${base}` },
        variants: [],
      };
    },
    target: (ref, _type, isPublic) =>
      isPublic ? cloudinaryDirectTarget('image', { public_id: ref.cloudinaryId }) : cloudinaryDirectTarget('raw', { public_id: ref.cloudinaryId, type: 'authenticated' }),
    publicUrl: (ref) => cloudinaryImageUrl(ref.cloudinaryId, 'webp'),
    stat: async () => ({}), // not checked (would cost Admin API calls); sizes come from the browser
  },
  blob: {
    plan(g, base, ext) {
      return {
        original: { blob: true, pathname: `originals/${g.id}/${base}.${ext}` },
        webp: { blob: true, pathname: `g/${g.id}/${base}.webp` },
        variants: PREVIEW_WIDTHS.map((w) => ({ w, blob: true, pathname: `g/${g.id}/${base}_w${w}.webp` })),
      };
    },
    // Same request @vercel/blob's put() makes from a browser, with a client token for this one pathname.
    async target(ref, type) {
      const { generateClientTokenFromReadWriteToken } = await import('@vercel/blob/client');
      const token = await generateClientTokenFromReadWriteToken({
        token: process.env.BLOB_READ_WRITE_TOKEN,
        pathname: ref.pathname,
        allowedContentTypes: [type],
        maximumSizeInBytes: MAX_BYTES,
        addRandomSuffix: false,
        allowOverwrite: true,
        validUntil: Date.now() + TARGET_TTL_S * 1000,
      });
      return {
        method: 'PUT',
        url: `https://vercel.com/api/blob/?${new URLSearchParams({ pathname: ref.pathname })}`,
        headers: {
          authorization: `Bearer ${token}`,
          'x-api-version': '13',
          'x-vercel-blob-access': 'public',
          'x-content-type': type,
          'x-add-random-suffix': '0',
          'x-allow-overwrite': '1',
        },
      };
    },
    async stat(ref) {
      const { head } = await import('@vercel/blob');
      try {
        const h = await head(ref.pathname);
        return { size: h.size, url: h.url };
      } catch (err) {
        if (/not.?found/i.test(err?.name || '') || /not.?found|does not exist/i.test(err?.message || '')) return null;
        throw err;
      }
    },
  },
  local: {
    plan(_g, base, ext) {
      return {
        original: { file: `${base}.${ext}` },
        webp: { file: `${base}.webp` },
        variants: PREVIEW_WIDTHS.map((w) => ({ w, file: `${base}_w${w}.webp` })),
      };
    },
    target: (ref, type, isPublic) => put(`/api/admin/direct-put/${signKey({ t: 'dput', d: isPublic ? 'p' : 'o', f: ref.file }, TARGET_TTL_S)}`, type),
    publicUrl: (ref) => `/uploads/${ref.file}`,
    async stat(ref, isPublic) {
      try {
        const st = await fs.promises.stat(path.join(isPublic ? UPLOAD_DIR : ORIGINALS_DIR, ref.file));
        return { size: st.size };
      } catch {
        return null;
      }
    },
  },
};

/* ------------------------------ routes ------------------------------ */

// Adds the routes to the admin router; `gallery(id)` finds a gallery.
export function directRoutes(r, gallery) {
  r.post('/galleries/:id/direct/start', async (req, res, next) => {
    try {
      const g = gallery(req.params.id);
      if (!g) return res.status(404).json({ error: 'Not found' });
      const files = req.body?.files;
      if (!Array.isArray(files) || !files.length || files.length > MAX_PER_CALL) return res.status(400).json({ error: `Send 1–${MAX_PER_CALL} files per request.` });
      assertCanStore('gallery');
      const storage = galleryStorage();
      const common = { storage, variantWidths: variantWidthsFor(storage), ...ENCODE };
      if (!directEnabled()) return res.json({ mode: 'server', ...common, items: [] });
      const driver = drivers[storage];
      const max = storage === 'cloudinary' ? cloudinaryMaxBytes : MAX_BYTES;
      const items = await mapLimit(files, 10, async (f) => {
        const name = cleanName(f?.name);
        const size = Math.round(Number(f?.size));
        const fromName = TYPES[extOf(name)] ? extOf(name) : '';
        const ext = fromName || EXT_OF_TYPE[String(f?.type || '').toLowerCase()] || '';
        const mime = TYPES[ext];
        const fail = (error) => ({ uploadId: null, error });
        if (!mime) return fail('Not a supported image (JPEG, PNG, WebP, TIFF, HEIC/AVIF or GIF).');
        if (!(size > 0)) return fail('The file is empty.');
        if (size > max) {
          return fail(storage === 'cloudinary'
            ? `Over Cloudinary's ${Math.round(max / MB)} MB limit — switch gallery storage to R2 (see README).`
            : `Over the ${Math.round(max / MB)} MB limit per photo.`);
        }
        const plan = driver.plan(g, rand(), ext);
        const fileName = name ? (extOf(name) === ext ? name : `${name.replace(/\.[a-z0-9]{1,5}$/i, '')}.${ext}`) : `photo.${ext}`;
        const uploadId = signKey({ t: 'gup', g: g.id, s: storage, n: name || fileName, fn: fileName, e: ext, m: mime, z: size, ...plan }, TOKEN_TTL_S);
        const [original, webp, ...variants] = await Promise.all([
          driver.target(plan.original, mime, false),
          driver.target(plan.webp, 'image/webp', true),
          ...plan.variants.map((v) => driver.target(v, 'image/webp', true)),
        ]);
        return { uploadId, original, webp, variants: plan.variants.map((v, i) => ({ w: v.w, target: variants[i] })) };
      });
      res.json({ mode: 'direct', ...common, items: items.map((it) => (it.error ? { uploadId: null, error: it.error } : it)) });
    } catch (err) {
      next(err);
    }
  });

  r.post('/galleries/:id/direct/finish', async (req, res, next) => {
    try {
      const g = gallery(req.params.id);
      if (!g) return res.status(404).json({ error: 'Not found' });
      const list = req.body?.items;
      if (!Array.isArray(list) || !list.length || list.length > MAX_PER_CALL) return res.status(400).json({ error: `Send 1–${MAX_PER_CALL} items per request.` });
      const failed = [];
      // Check every file is really in storage (bounded, in parallel), then record them in order.
      const checked = await mapLimit(list, 8, async (it) => {
        const uploadId = typeof it?.uploadId === 'string' ? it.uploadId : '';
        const k = verifyKey(uploadId);
        const fail = (error) => (failed.push({ uploadId, error }), null);
        if (!k || k.t !== 'gup' || k.g !== g.id || !drivers[k.s]) return fail('Invalid or expired upload.');
        const width = Math.round(Number(it.width));
        const height = Math.round(Number(it.height));
        if (!(width > 0 && height > 0 && width <= 100000 && height <= 100000)) return fail('Missing image size.');
        const driver = drivers[k.s];
        const sent = new Set((Array.isArray(it.variants) ? it.variants : []).map(Number));
        const variants = (k.variants || []).filter((v) => sent.has(v.w));
        try {
          const [orig, webp, ...vs] = await Promise.all([driver.stat(k.original, false), driver.stat(k.webp, true), ...(k.s === 'blob' ? variants.map((v) => driver.stat(v, true)) : [])]);
          if (!orig) return fail('The original file was not uploaded.');
          if (!webp) return fail('The WebP file was not uploaded.');
          if (orig.size > MAX_BYTES && k.s !== 'cloudinary') return fail('The original is too large.');
          if (k.s === 'blob' && vs.some((v) => !v)) return fail('A preview size was not uploaded.');
          const url = (ref, st) => st?.url || driver.publicUrl(ref);
          const stored = { url: url(k.webp, webp), file: null, ...k.webp };
          const previews = variants.map((v, i) => ({ ...v, url: url(v, vs[i]), ...(v.file ? {} : { file: null }) })).sort((a, b) => a.w - b.w);
          const original = { ...k.original, ...(orig.url ? { url: orig.url } : {}), ext: k.e, mime: k.m, size: orig.size || k.z, name: k.fn };
          // Real size from storage when it was checked; Cloudinary isn't checked, so the browser's figure.
          const webpSize = webp.size || Math.round(Number(it.webpSize)) || 0;
          return { uploadId, key: `${k.s}:${k.webp.s3Key || k.webp.cloudinaryId || k.webp.pathname || k.webp.file}`, stored, previews, original, width, height, webpSize, name: k.n, storage: k.s };
        } catch (err) {
          console.error('[gallery direct finish]', err.message);
          return fail('Could not check the upload. Try again.');
        }
      });
      const live = gallery(g.id);
      if (!live) return res.status(404).json({ error: 'Not found' });
      const created = [];
      const out = (p) => created.push(galleryAdminPhoto(p));
      let added = 0;
      for (const c of checked) {
        if (!c) continue;
        // Finishing the same upload again returns the photo already made.
        const existing = db().photos.find((p) => p.uploadKey === c.key);
        if (existing) {
          out(existing);
          continue;
        }
        const p = photoRecord(c.stored, c.width, c.height, {
          alt: niceName(c.name), name: c.name, format: 'webp', ...(c.webpSize > 0 ? { size: c.webpSize } : {}), original: c.original, galleryId: live.id, uploadKey: c.key,
          ...(c.storage === 'cloudinary' ? {} : { variants: c.previews }),
        });
        db().photos.push(p);
        live.photoIds.push(p.id);
        out(p);
        added++;
      }
      if (added) save();
      res.json({ created, failed });
    } catch (err) {
      next(err);
    }
  });

  // Local-disk driver: the browser PUTs each file here (admins only). The body
  // is streamed to disk, never held in memory.
  r.put('/direct-put/:token', async (req, res) => {
    const k = verifyKey(req.params.token);
    const file = k?.t === 'dput' && typeof k.f === 'string' && /^[\w.-]+$/.test(k.f) && !k.f.startsWith('.') ? k.f : '';
    if (!file) return res.status(403).json({ error: 'Invalid or expired upload link.' });
    if (Number(req.get('content-length')) > MAX_BYTES) {
      res.set('Connection', 'close');
      return res.status(413).json({ error: 'File too large.' });
    }
    const dir = k.d === 'p' ? UPLOAD_DIR : ORIGINALS_DIR;
    const target = path.join(dir, file);
    const tmp = `${target}.part-${crypto.randomBytes(6).toString('hex')}`;
    let bytes = 0;
    const cap = new Transform({
      transform(chunk, _enc, cb) {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) return cb(Object.assign(new Error('File too large.'), { status: 413 }));
        cb(null, chunk);
      },
    });
    try {
      await fs.promises.mkdir(dir, { recursive: true });
      await pipeline(req, cap, fs.createWriteStream(tmp));
      if (!bytes) throw Object.assign(new Error('Empty upload.'), { status: 400 });
      await fs.promises.rename(tmp, target);
      res.json({ ok: true, size: bytes });
    } catch (err) {
      fs.rm(tmp, { force: true }, () => {});
      if (res.headersSent) return;
      res.set('Connection', 'close');
      res.status(err.status || 400).json({ error: err.status ? err.message : 'Upload interrupted.' });
    }
  });
}
