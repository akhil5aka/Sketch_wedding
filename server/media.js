// Photo storage shared by the media library, client galleries and the
// Instagram import: local disk, Cloudinary (CLOUDINARY_URL) or Vercel Blob.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { imageSize } from 'image-size';
import { newId, UPLOAD_DIR, DATA_DIR, STORAGE } from './db.js';
import { cloudinaryEnabled, cloudinaryUpload, cloudinaryDelete, cloudinaryUploadPrivate, cloudinaryDeletePrivate, cloudinaryPrivateUrl } from './cloudinary.js';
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

const record = (stored, width, height, extra) => ({
  id: newId(),
  ...stored,
  width,
  height,
  ratio: +(width / height).toFixed(4),
  orientation: orientationOf(width / height),
  createdAt: new Date().toISOString(),
  ...extra,
});

const niceName = (name) => String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 200);

// A file received by multer -> photo record (not yet added to the database).
export async function photoFromUpload(f, extra = {}) {
  try {
    const { width, height } = imageSize(f.buffer || fs.readFileSync(f.path));
    if (!width || !height) throw new Error('no size');
    const cloud = cloudinaryEnabled ? await cloudinaryUpload(f) : null;
    const stored = cloud ? { url: cloud.url, file: null, cloudinaryId: cloud.publicId } : { url: `/uploads/${f.filename}`, file: f.filename };
    return record(stored, width, height, { alt: niceName(f.originalname), name: String(f.originalname || '').slice(0, 200), ...extra });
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
  return record(stored, width, height, { alt: niceName(name), ...extra });
}

// Delete the stored file of a photo we own (never the repo's public/ images),
// plus the private original of a client-gallery photo.
export function removePhotoFile(p) {
  if (p.cloudinaryId) cloudinaryDelete(p.cloudinaryId).catch((err) => console.error('[cloudinary] delete failed', err));
  if (p.blob) import('@vercel/blob').then(({ del }) => del(p.url)).catch((err) => console.error('[blob] delete failed', err));
  if (p.file) {
    const target = path.resolve(UPLOAD_DIR, p.file);
    if (target.startsWith(UPLOAD_DIR + path.sep)) fs.rm(target, { force: true }, () => {});
  }
  if (p.original) removeOriginal(p.original);
}

// Stream the bytes of a photo's public file (local file or remote URL).
export async function openPhoto(p) {
  if (p.file) {
    const f = path.resolve(UPLOAD_DIR, p.file);
    if (!f.startsWith(UPLOAD_DIR + path.sep)) throw new Error('bad path');
    return fs.createReadStream(f);
  }
  if (/^https:\/\//.test(p.url)) {
    const res = await fetch(p.url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
    const { Readable } = await import('node:stream');
    return Readable.fromWeb(res.body);
  }
  throw new Error('photo not available');
}

export const photoOut = (p) =>
  p && { id: p.id, url: p.url, width: p.width, height: p.height, ratio: p.ratio, orientation: p.orientation, alt: p.alt };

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
const randomName = (ext) => `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
const blobEnabled = () => STORAGE === 'redis' && Boolean(process.env.BLOB_READ_WRITE_TOKEN);

let sharpLib;
const loadSharp = async () => (sharpLib ||= (await import('sharp')).default);

// Full-resolution, high-quality WebP for clients: EXIF orientation applied,
// colour profile kept, only shrunk past WebP's 16383 px limit.
export async function toClientWebp(buffer) {
  const sharp = await loadSharp();
  const opts = { failOn: 'none', limitInputPixels: false };
  const meta = await sharp(buffer, opts).metadata();
  const w = meta.autoOrient?.width || meta.width;
  const h = meta.autoOrient?.height || meta.height;
  if (!w || !h) throw new Error('not an image');
  let img = sharp(buffer, opts).rotate();
  if (w > WEBP_MAX || h > WEBP_MAX) img = img.resize({ width: WEBP_MAX, height: WEBP_MAX, fit: 'inside', withoutEnlargement: true });
  if (meta.icc && meta.space !== 'cmyk') img = img.keepIccProfile();
  const { data, info } = await img.webp({ quality: 90, effort: 4, smartSubsample: true }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, format: meta.format };
}

async function storePublicWebp(data, base) {
  if (cloudinaryEnabled) {
    const cloud = await cloudinaryUpload({ buffer: data, mimetype: 'image/webp', originalname: `${base}.webp` });
    return { url: cloud.url, file: null, cloudinaryId: cloud.publicId };
  }
  if (blobEnabled()) {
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
  if (cloudinaryEnabled) {
    const { publicId } = await cloudinaryUploadPrivate(buffer, randomName(ext), mime);
    return { cloudinaryId: publicId };
  }
  if (blobEnabled()) {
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

function removeOriginal(o) {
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
  let stored;
  try {
    const buffer = f.buffer || (await fs.promises.readFile(f.path));
    const name = String(f.originalname || '').replace(/[\\/]+/g, '_').replace(/\p{Cc}+/gu, '').slice(0, 200);
    const { data, width, height, format } = await toClientWebp(buffer);
    // Extension and type follow the real file content (a JPEG named .png stays a JPEG).
    const kind = KINDS[format];
    const ext = kind ? (kind.exts.includes(extOf(name)) ? `.${extOf(name)}` : `.${kind.exts[0]}`) : extOf(name) ? `.${extOf(name)}` : GALLERY_ALLOWED[f.mimetype] || '';
    const mime = kind?.mime || f.mimetype;
    const base = name.replace(/\.[a-z0-9]{1,5}$/i, '') || 'photo';
    stored = await storePublicWebp(data, base);
    const fileName = name ? (ext && extOf(name) !== ext.slice(1) ? `${name.replace(/\.[a-z0-9]{1,5}$/i, '')}${ext}` : name) : `photo${ext}`;
    const original = { ...(await storePrivateOriginal(buffer, ext, mime)), ext: ext.slice(1), mime, size: buffer.length, name: fileName };
    return record(stored, width, height, { alt: niceName(name), name, format: 'webp', original, ...extra });
  } catch (err) {
    if (stored) removePhotoFile(stored);
    throw err;
  } finally {
    if (f.path) fs.rm(f.path, { force: true }, () => {});
  }
}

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

// Stream the original bytes (falls back to the public file for legacy photos).
export async function openOriginal(p) {
  const o = p.original;
  if (!o) return openPhoto(p);
  if (o.file) {
    const f = path.resolve(ORIGINALS_DIR, o.file);
    if (!f.startsWith(ORIGINALS_DIR + path.sep)) throw new Error('bad path');
    return fs.createReadStream(f);
  }
  const url = o.cloudinaryId ? cloudinaryPrivateUrl(o.cloudinaryId) : o.url;
  if (!/^https:\/\//.test(url || '')) throw new Error('original not available');
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
  const { Readable } = await import('node:stream');
  return Readable.fromWeb(res.body);
}

// Content-Disposition for a download, safe for any file name.
export const attachment = (name) => {
  const clean = String(name || 'download').replace(/[\r\n"\\/]+/g, '').trim() || 'download';
  return `attachment; filename="${clean.replace(/[^\x20-\x7e]+/g, '_')}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
};
