// Photo storage shared by the media library, client galleries and the
// Instagram import: local disk, Cloudinary (CLOUDINARY_URL) or Vercel Blob.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import multer from 'multer';
import { imageSize } from 'image-size';
import { newId, UPLOAD_DIR, DATA_DIR, STORAGE } from './db.js';
import { cloudinaryEnabled, cloudinaryUpload, cloudinaryDelete, cloudinaryUploadPrivate, cloudinaryDeletePrivate, cloudinaryPrivateUrl } from './cloudinary.js';
import { s3Enabled, S3, s3Url, s3Delete, s3Put, s3PublicUrl } from './s3.js';
import { orientationOf } from '../src/shared/sections.js';

export const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' };
const EXT = { jpg: '.jpg', png: '.png', webp: '.webp', gif: '.gif', avif: '.avif' };
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };

export const upload = multer({
  storage: cloudinaryEnabled
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: UPLOAD_DIR,
        filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ALLOWED[file.mimetype]}`),
      }),
  limits: { fileSize: 30 * 1024 * 1024, files: 50 },
  fileFilter: (_req, file, cb) => cb(null, Boolean(ALLOWED[file.mimetype])),
});

export const photoRecord = (stored, width, height, extra) => ({
  id: newId(),
  ...stored,
  width,
  height,
  ratio: +(width / height).toFixed(4),
  orientation: orientationOf(width / height),
  createdAt: new Date().toISOString(),
  ...extra,
});

export const niceName = (name) => String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 200);

// A file received by multer -> photo record (not yet added to the database).
export async function photoFromUpload(f, extra = {}) {
  try {
    const { width, height } = imageSize(f.buffer || fs.readFileSync(f.path));
    if (!width || !height) throw new Error('no size');
    const cloud = cloudinaryEnabled ? await cloudinaryUpload(f) : null;
    const stored = cloud ? { url: cloud.url, file: null, cloudinaryId: cloud.publicId } : { url: `/uploads/${f.filename}`, file: f.filename };
    return photoRecord(stored, width, height, { alt: niceName(f.originalname), name: String(f.originalname || '').slice(0, 200), ...extra });
  } catch (err) {
    if (f.path) fs.rm(f.path, () => {});
    throw err;
  }
}

// Raw image bytes (e.g. downloaded from Instagram) -> photo record.
export async function photoFromBuffer(buffer, name, extra = {}) {
  const { width, height, type } = imageSize(buffer);
  if (!width || !height || !EXT[type]) throw new Error('not an image');
  let stored;
  if (cloudinaryEnabled) {
    const cloud = await cloudinaryUpload({ buffer, mimetype: MIME[type], originalname: `${name}${EXT[type]}` });
    stored = { url: cloud.url, file: null, cloudinaryId: cloud.publicId };
  } else if (STORAGE === 'redis' && process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import('@vercel/blob');
    const blob = await put(`${name}${EXT[type]}`, buffer, { access: 'public', addRandomSuffix: true, contentType: MIME[type] });
    stored = { url: blob.url, file: null, blob: true };
  } else {
    const file = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${EXT[type]}`;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, file), buffer);
    stored = { url: `/uploads/${file}`, file };
  }
  return photoRecord(stored, width, height, { alt: niceName(name), ...extra });
}

// Delete one stored public file (local / Cloudinary / Vercel Blob / S3).
function removeStored(p) {
  if (p.s3Key) s3Delete(p.s3Bucket || S3.bucket, p.s3Key).catch((err) => console.error('[s3] delete failed', err));
  if (p.cloudinaryId) cloudinaryDelete(p.cloudinaryId).catch((err) => console.error('[cloudinary] delete failed', err));
  if (p.blob) import('@vercel/blob').then(({ del }) => del(p.url)).catch((err) => console.error('[blob] delete failed', err));
  if (p.file) {
    const target = path.resolve(UPLOAD_DIR, p.file);
    if (target.startsWith(UPLOAD_DIR + path.sep)) fs.rm(target, { force: true }, () => {});
  }
}

// Delete the stored file of a photo we own (never the repo's public/ images),
// its preview sizes, plus the private original of a client-gallery photo.
export function removePhotoFile(p) {
  removeStored(p);
  for (const v of p.variants || []) removeStored(v);
  if (p.original) removeOriginal(p.original);
}

// Absolute path of a photo's public file on local disk (null if not local).
export function localPhotoPath(p) {
  if (!p.file) return null;
  const f = path.resolve(UPLOAD_DIR, p.file);
  return f.startsWith(UPLOAD_DIR + path.sep) ? f : null;
}

// Stream the bytes of a photo's public file (local file or remote URL). A
// remote stream carries `size` when the server reported an exact length.
export async function openPhoto(p) {
  if (p.s3Key) return openRemote(s3Url('GET', p.s3Bucket || S3.bucket, p.s3Key, { expires: 900 }), 60000);
  if (p.file) {
    const f = localPhotoPath(p);
    if (!f) throw new Error('bad path');
    return fs.createReadStream(f);
  }
  if (/^https:\/\//.test(p.url)) return openRemote(p.url, 60000);
  throw new Error('photo not available');
}

async function openRemote(url, timeout) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
  const { Readable } = await import('node:stream');
  const stream = Readable.fromWeb(res.body);
  const len = Number(res.headers.get('content-length'));
  // fetch decodes gzip/br bodies, so the header length only holds for identity.
  if (len > 0 && !res.headers.get('content-encoding')) stream.size = len;
  return stream;
}

export const photoOut = (p) =>
  p && {
    id: p.id, url: p.url, width: p.width, height: p.height, ratio: p.ratio, orientation: p.orientation, alt: p.alt,
    ...(p.variants?.length ? { variants: p.variants.map(({ w, url }) => ({ w, url })) } : {}),
  };

// Run fn over items with at most `limit` running at once; results keep the input order.
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}
// How many big photos are encoded at once, across all requests. libwebp uses
// one thread per image, and a ~40 MP photo needs roughly 400 MB while being
// encoded, so this follows both the CPU count and the memory (or container
// limit). GALLERY_CONCURRENCY overrides it.
export const IMAGE_CONCURRENCY = (() => {
  const set = Number(process.env.GALLERY_CONCURRENCY);
  if (set >= 1) return Math.floor(set);
  const limit = process.constrainedMemory?.() || 0;
  const mem = limit > 0 && limit < os.totalmem() ? limit : os.totalmem();
  const cpus = os.availableParallelism?.() || os.cpus().length || 1;
  return Math.max(1, Math.min(4, cpus, Math.floor(mem / (768 * 1024 * 1024))));
})();
let running = 0;
const waiting = [];
async function withImageSlot(fn) {
  if (running >= IMAGE_CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/* --------------------- client galleries: WebP + private original --------------------- */

// Gallery uploads: larger files (full-resolution exports) and TIFF too. Kept in
// memory (the admin uploads a few files per request) so nothing lands in a
// public folder before it is processed.
export const GALLERY_ALLOWED = { ...ALLOWED, 'image/tiff': '.tif' };
export const galleryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024, files: 20 },
  fileFilter: (_req, file, cb) => cb(null, Boolean(GALLERY_ALLOWED[file.mimetype])),
});

// Originals live outside UPLOAD_DIR (which is served publicly at /uploads).
const inside = (dir, parent) => dir === parent || dir.startsWith(parent + path.sep);
export const ORIGINALS_DIR = (() => {
  const wanted = path.resolve(process.env.ORIGINALS_DIR || path.join(DATA_DIR, 'originals'));
  return inside(wanted, UPLOAD_DIR) ? path.join(path.dirname(UPLOAD_DIR), `${path.basename(UPLOAD_DIR)}-originals`) : wanted;
})();

const WEBP_MAX = 16383;
export const randomName = (ext) => `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
export const blobEnabled = () => STORAGE === 'redis' && Boolean(process.env.BLOB_READ_WRITE_TOKEN);

// Where client-gallery photos are stored: S3/R2 when configured (recommended
// for big photos), else Cloudinary, Vercel Blob or the local disk.
// GALLERY_STORAGE=s3|cloudinary|blob|local forces one (when it is set up).
const DRIVERS = { s3: () => s3Enabled, cloudinary: () => cloudinaryEnabled, blob: blobEnabled, local: () => !process.env.VERCEL };
export function galleryStorage() {
  const forced = String(process.env.GALLERY_STORAGE || '').trim().toLowerCase();
  if (DRIVERS[forced]?.()) return forced;
  return ['s3', 'cloudinary', 'blob'].find((k) => DRIVERS[k]()) || 'local';
}
if (process.env.GALLERY_STORAGE && galleryStorage() !== String(process.env.GALLERY_STORAGE).trim().toLowerCase()) {
  console.warn(`[gallery] GALLERY_STORAGE=${process.env.GALLERY_STORAGE} is not set up: using ${galleryStorage()}.`);
}
const galleryOnCloudinary = () => galleryStorage() === 'cloudinary';

let sharpLib;
const loadSharp = async () => {
  if (!sharpLib) {
    sharpLib = (await import('sharp')).default;
    // Gallery images are big one-off inputs: caching their pixels only costs memory.
    sharpLib.cache(false);
  }
  return sharpLib;
};

// Main client WebP. effort 2 without smartSubsample encodes a 40 MP photo
// ~7x faster than effort 4 + smartSubsample at about the same fidelity.
// Quality 82 (GALLERY_WEBP_QUALITY, 0–100): re-encoding an already-compressed
// JPEG at 92 made WebPs 7–50% LARGER than a typical exported JPEG; 82 is
// 30–60% of a camera/high-quality JPEG and still visually the same at normal
// viewing. If the WebP still comes out at 90% or more of the original's size
// it is encoded once more 10 points lower and the smaller file is kept.
const envQuality = Number(process.env.GALLERY_WEBP_QUALITY);
export const WEBP_QUALITY = process.env.GALLERY_WEBP_QUALITY && envQuality >= 0 && envQuality <= 100 ? Math.round(envQuality) : 82;
export const WEBP_RETRY_QUALITY = Math.max(0, WEBP_QUALITY - 10);
export const WEBP_RETRY_RATIO = 0.9;
// Optional cap on the client WebP's long edge (GALLERY_MAX_EDGE, px); off by default (full resolution).
const envEdge = Math.round(Number(process.env.GALLERY_MAX_EDGE));
export const GALLERY_MAX_EDGE = envEdge >= 500 && envEdge < WEBP_MAX ? envEdge : WEBP_MAX;
const WEBP_MAIN = { quality: WEBP_QUALITY, effort: 2 };
// Smaller previews for thumbnails / the lightbox (long galleries load fast).
export const PREVIEW_WIDTHS = [480, 1024, 2048];
export const PREVIEW_QUALITY = 82;
const WEBP_PREVIEW = { quality: PREVIEW_QUALITY, effort: 2 };
const SHARP_IN = { failOn: 'none', limitInputPixels: false };

async function encodePreviews(sharp, buffer, width) {
  const widths = PREVIEW_WIDTHS.filter((w) => w < width);
  return Promise.all(
    widths.map(async (w) => {
      // Converted to sRGB (sharp's default) so browsers show them like the main file.
      const { data, info } = await sharp(buffer, SHARP_IN).rotate().resize({ width: w }).webp(WEBP_PREVIEW).toBuffer({ resolveWithObject: true });
      return { w: info.width, data };
    }),
  );
}

// Full-resolution WebP for clients: EXIF orientation applied, colour profile
// kept, only shrunk past WebP's 16383 px limit (or GALLERY_MAX_EDGE). With
// { previews: true } also returns smaller WebPs, encoded at the same time.
// `originalSize` (bytes) turns on the "not smaller than the original" retry.
export async function toClientWebp(buffer, { previews = false, meta: known, originalSize = buffer.length } = {}) {
  const sharp = await loadSharp();
  const meta = known || (await sharp(buffer, SHARP_IN).metadata());
  const w = meta.autoOrient?.width || meta.width;
  const h = meta.autoOrient?.height || meta.height;
  if (!w || !h) throw new Error('not an image');
  const edge = GALLERY_MAX_EDGE;
  const pipeline = () => {
    let img = sharp(buffer, SHARP_IN).rotate();
    if (w > edge || h > edge) img = img.resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true });
    if (meta.icc && meta.space !== 'cmyk') img = img.keepIccProfile();
    return img;
  };
  const scale = Math.min(1, edge / Math.max(w, h));
  const [first, variants] = await Promise.all([
    pipeline().webp(WEBP_MAIN).toBuffer({ resolveWithObject: true }),
    previews ? encodePreviews(sharp, buffer, Math.round(w * scale)) : [],
  ]);
  let { data, info } = first;
  if (originalSize > 0 && data.length >= originalSize * WEBP_RETRY_RATIO && WEBP_RETRY_QUALITY < WEBP_QUALITY) {
    const again = await pipeline().webp({ ...WEBP_MAIN, quality: WEBP_RETRY_QUALITY }).toBuffer({ resolveWithObject: true });
    if (again.data.length < data.length) ({ data, info } = again);
  }
  return { data, width: info.width, height: info.height, format: meta.format, variants };
}

// Preview sizes of an existing photo (from its public file), for backfilling.
export async function previewsFor(p) {
  const stream = await openPhoto(p);
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  const buffer = Buffer.concat(chunks);
  const sharp = await loadSharp();
  const meta = await sharp(buffer, SHARP_IN).metadata();
  const width = meta.autoOrient?.width || meta.width;
  if (!width) throw new Error('not an image');
  return storePreviews(await withImageSlot(() => encodePreviews(sharp, buffer, width)), String(p.name || p.id).replace(/\.[a-z0-9]{1,5}$/i, ''));
}

// Stores encoded previews like the main WebP. Cloudinary resizes on the fly
// (Photo.jsx asks for w_ transforms), so no copies are kept there.
async function storePreviews(encoded, base) {
  if (galleryOnCloudinary() || !encoded.length) return [];
  const stored = await Promise.allSettled(encoded.map(async ({ w, data }) => ({ w, ...(await storePublicWebp(data, `${base}-${w}w`)) })));
  const ok = stored.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (ok.length < stored.length) {
    ok.forEach(removeStored);
    throw stored.find((r) => r.status === 'rejected').reason;
  }
  return ok.sort((a, b) => a.w - b.w);
}
// Can this photo get stored previews? (Cloudinary photos are resized by URL.)
export const canHavePreviews = (p) => !galleryOnCloudinary() && !p.cloudinaryId && Boolean(p.s3Key || p.file || /^https:\/\//.test(p.url || ''));

async function storePublicWebp(data, base) {
  const where = galleryStorage();
  if (where === 's3') {
    const key = `g/${randomName('.webp')}`;
    await s3Put(S3.bucket, key, data, 'image/webp', { 'Cache-Control': 'public, max-age=31536000, immutable' });
    return { url: s3PublicUrl(key), file: null, s3Key: key, s3Bucket: S3.bucket };
  }
  if (where === 'cloudinary') {
    const cloud = await cloudinaryUpload({ buffer: data, mimetype: 'image/webp', originalname: `${base}.webp` });
    return { url: cloud.url, file: null, cloudinaryId: cloud.publicId };
  }
  if (where === 'blob') {
    const { put } = await import('@vercel/blob');
    const blob = await put(`${base.replace(/[^\w-]+/g, '-') || 'photo'}.webp`, data, { access: 'public', addRandomSuffix: true, contentType: 'image/webp' });
    return { url: blob.url, file: null, blob: true };
  }
  const file = randomName('.webp');
  await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(UPLOAD_DIR, file), data);
  return { url: `/uploads/${file}`, file };
}

async function storePrivateOriginal(buffer, ext, mime) {
  const where = galleryStorage();
  if (where === 's3') {
    const key = `originals/${randomName(ext)}`;
    await s3Put(S3.privateBucket, key, buffer, mime);
    return { s3Key: key, s3Bucket: S3.privateBucket };
  }
  if (where === 'cloudinary') {
    const { publicId } = await cloudinaryUploadPrivate(buffer, randomName(ext), mime);
    return { cloudinaryId: publicId };
  }
  if (where === 'blob') {
    // Blob has no private store here: an unguessable URL that is never sent to clients.
    const { put } = await import('@vercel/blob');
    const blob = await put(`originals/${randomName(ext)}`, buffer, { access: 'public', addRandomSuffix: true, contentType: mime });
    return { url: blob.url, blob: true };
  }
  const file = randomName(ext);
  await fs.promises.mkdir(ORIGINALS_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(ORIGINALS_DIR, file), buffer);
  return { file };
}

export function removeOriginal(o) {
  if (o.s3Key) s3Delete(o.s3Bucket || S3.privateBucket, o.s3Key).catch((err) => console.error('[s3] original delete failed', err));
  if (o.cloudinaryId) cloudinaryDeletePrivate(o.cloudinaryId).catch((err) => console.error('[cloudinary] original delete failed', err));
  if (o.blob && o.url) import('@vercel/blob').then(({ del }) => del(o.url)).catch((err) => console.error('[blob] original delete failed', err));
  if (o.file) {
    const target = path.resolve(ORIGINALS_DIR, o.file);
    if (target.startsWith(ORIGINALS_DIR + path.sep)) fs.rm(target, { force: true }, () => {});
  }
}

const KINDS = {
  jpeg: { exts: ['jpg', 'jpeg', 'jpe'], mime: 'image/jpeg' },
  png: { exts: ['png'], mime: 'image/png' },
  webp: { exts: ['webp'], mime: 'image/webp' },
  gif: { exts: ['gif'], mime: 'image/gif' },
  tiff: { exts: ['tif', 'tiff'], mime: 'image/tiff' },
  heif: { exts: ['avif', 'heic', 'heif'], mime: 'image/avif' },
};
const extOf = (name) => (String(name || '').match(/\.([a-z0-9]{1,5})$/i)?.[1] || '').toLowerCase();

// A file received by galleryUpload -> photo record whose public file is a WebP
// and whose original bytes are kept privately in `original`.
export async function galleryPhotoFromUpload(f, extra = {}) {
  const cleanup = [];
  try {
    const buffer = f.buffer || (await fs.promises.readFile(f.path));
    const name = String(f.originalname || '').replace(/[\\/]+/g, '_').replace(/\p{Cc}+/gu, '').slice(0, 200);
    // The original only needs its real type (from the file's header) to be stored,
    // so it is written while the WebPs are being encoded.
    const sharp = await loadSharp();
    const meta = await sharp(buffer, SHARP_IN).metadata();
    const { format } = meta;
    // Extension and type follow the real file content (a JPEG named .png stays a JPEG).
    const kind = KINDS[format];
    const ext = kind ? (kind.exts.includes(extOf(name)) ? `.${extOf(name)}` : `.${kind.exts[0]}`) : extOf(name) ? `.${extOf(name)}` : GALLERY_ALLOWED[f.mimetype] || '';
    const mime = kind?.mime || f.mimetype;
    const base = name.replace(/\.[a-z0-9]{1,5}$/i, '') || 'photo';
    const fileName = name ? (ext && extOf(name) !== ext.slice(1) ? `${name.replace(/\.[a-z0-9]{1,5}$/i, '')}${ext}` : name) : `photo${ext}`;

    // Every step settles before we decide, so a failure never leaves files behind.
    const track = (promise, undo) => promise.then((v) => (cleanup.push(() => undo(v)), v));
    const settled = async (promises) => {
      const rs = await Promise.allSettled(promises);
      const bad = rs.find((r) => r.status === 'rejected');
      if (bad) throw bad.reason;
      return rs.map((r) => r.value);
    };
    const [stored0, { stored, previews, width, height, size }] = await settled([
      track(storePrivateOriginal(buffer, ext, mime), removeOriginal),
      withImageSlot(() => toClientWebp(buffer, { previews: !galleryOnCloudinary(), meta })).then(async ({ data, width, height, variants }) => {
        const [stored, previews] = await settled([
          track(storePublicWebp(data, base), removeStored),
          track(storePreviews(variants, base), (list) => list.forEach(removeStored)),
        ]);
        return { stored, previews, width, height, size: data.length };
      }),
    ]);
    const original = { ...stored0, ext: ext.slice(1), mime, size: buffer.length, name: fileName };
    return photoRecord(stored, width, height, { alt: niceName(name), name, format: 'webp', size, original, ...(previews.length ? { variants: previews } : {}), ...extra });
  } catch (err) {
    cleanup.forEach((undo) => undo());
    throw err;
  } finally {
    if (f.path) fs.rm(f.path, { force: true }, () => {});
  }
}

// Older gallery photos (uploaded before WebP copies existed) have one public
// file that clients download as is. This makes their client WebP (+ previews)
// and keeps the old file as the private original, so clients get the WebP.
// Returns the fields to merge into the photo, and `old` (files to delete
// once the record is saved) — or throws, leaving nothing behind.
export const needsWebpCopy = (p) => !p.original && p.format !== 'webp' && Boolean(p.s3Key || p.file || p.cloudinaryId || p.blob || /^https:\/\//.test(p.url || ''));
export async function webpCopyOf(p) {
  const stream = await openPhoto(p);
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  const buffer = Buffer.concat(chunks);
  const sharp = await loadSharp();
  const meta = await sharp(buffer, SHARP_IN).metadata();
  const kind = KINDS[meta.format];
  if (!kind) throw new Error('not a supported image');
  const ext = kind.exts.includes(LEGACY_EXT(p.url)) ? LEGACY_EXT(p.url) : kind.exts[0];
  const base = String(p.name || p.alt || 'photo').replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 150) || 'photo';
  const cleanup = [];
  try {
    const original0 = await storePrivateOriginal(buffer, `.${ext}`, kind.mime);
    cleanup.push(() => removeOriginal(original0));
    const { data, width, height, variants } = await withImageSlot(() => toClientWebp(buffer, { previews: !galleryOnCloudinary(), meta }));
    const stored = await storePublicWebp(data, base);
    cleanup.push(() => removeStored(stored));
    const previews = await storePreviews(variants, base);
    const name = withExt(String(p.name || base), ext);
    const fields = {
      url: stored.url, file: null, s3Key: undefined, s3Bucket: undefined, cloudinaryId: undefined, blob: undefined, ...stored,
      width, height, ratio: +(width / height).toFixed(4), orientation: orientationOf(width / height),
      format: 'webp', size: data.length, original: { ...original0, ext, mime: kind.mime, size: buffer.length, name },
      variants: previews.length ? previews : undefined,
    };
    // The old public file and old previews go once the record points at the new files.
    const old = { url: p.url, file: p.file, s3Key: p.s3Key, s3Bucket: p.s3Bucket, cloudinaryId: p.cloudinaryId, blob: p.blob, variants: p.variants };
    return { fields, old, created: { ...stored, variants: previews, original: fields.original } };
  } catch (err) {
    cleanup.forEach((undo) => undo());
    throw err;
  }
}
// What the admin sees for a gallery photo: sizes of the client WebP and the original.
export const galleryAdminPhoto = (p) => ({
  ...photoOut(p), name: p.name || '', hasOriginal: Boolean(p.original), originalExt: originalInfo(p).ext,
  ...(needsWebpCopy(p) ? { needsWebp: true } : {}),
  ...(p.size > 0 ? { size: p.size } : {}),
  ...(p.original?.size > 0 ? { originalSize: p.original.size } : {}),
});

const LEGACY_EXT = (url) => (String(url || '').match(/\.(jpe?g|png|webp|gif|avif|tiff?)(\?|$)/i)?.[1] || 'jpg').toLowerCase();
const MIME_OF = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff' };
const withExt = (name, ext) => (extOf(name) ? name : `${name}.${ext}`);

// Filename / extension / type of the photographer's original (legacy photos
// without a stored original: their single public file).
export function originalInfo(p, fallbackBase = 'photo') {
  if (p.original) {
    const ext = p.original.ext || extOf(p.original.name) || 'jpg';
    return { name: withExt(p.original.name || p.name || `${fallbackBase}.${ext}`, ext), ext, mime: p.original.mime || MIME_OF[ext] || 'application/octet-stream' };
  }
  const ext = LEGACY_EXT(p.url);
  return { name: p.name || `${fallbackBase}.${ext}`, ext, mime: MIME_OF[ext] || `image/${ext}` };
}

// What clients download: the WebP named after the original (DSC_0012.jpg ->
// DSC_0012.webp). Legacy photos keep their own file name and type.
export function clientFileInfo(p, fallbackBase = 'photo') {
  if (p.format !== 'webp') return originalInfo({ url: p.url, name: p.name }, fallbackBase);
  const base = String(p.name || '').replace(/\.[a-z0-9]{1,5}$/i, '') || fallbackBase;
  return { name: `${base}.webp`, ext: 'webp', mime: 'image/webp' };
}

// Absolute path of the original on local disk (legacy photos: their public
// file), or null when it is stored remotely.
export function localOriginalPath(p) {
  const o = p.original;
  if (!o) return localPhotoPath(p);
  if (!o.file) return null;
  const f = path.resolve(ORIGINALS_DIR, o.file);
  return f.startsWith(ORIGINALS_DIR + path.sep) ? f : null;
}

// Stream the original bytes (falls back to the public file for legacy photos).
export async function openOriginal(p) {
  const o = p.original;
  if (!o) return openPhoto(p);
  if (o.file) {
    const f = path.resolve(ORIGINALS_DIR, o.file);
    if (!f.startsWith(ORIGINALS_DIR + path.sep)) throw new Error('bad path');
    return fs.createReadStream(f);
  }
  if (o.s3Key) return openRemote(s3Url('GET', o.s3Bucket || S3.privateBucket, o.s3Key, { expires: 900 }), 120000);
  const url = o.cloudinaryId ? cloudinaryPrivateUrl(o.cloudinaryId) : o.url;
  if (!/^https:\/\//.test(url || '')) throw new Error('original not available');
  return openRemote(url, 120000);
}

// Content-Disposition for a download, safe for any file name.
export const attachment = (name) => {
  const clean = String(name || 'download').replace(/[\r\n"\\/]+/g, '').trim() || 'download';
  return `attachment; filename="${clean.replace(/[^\x20-\x7e]+/g, '_')}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
};
