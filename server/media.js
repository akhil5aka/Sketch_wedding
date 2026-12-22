// Photo storage shared by the media library, client galleries and the
// Instagram import: local disk, Cloudinary (CLOUDINARY_URL) or Vercel Blob.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { imageSize } from 'image-size';
import { newId, UPLOAD_DIR, STORAGE } from './db.js';
import { cloudinaryEnabled, cloudinaryUpload, cloudinaryDelete } from './cloudinary.js';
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

// Delete the stored file of a photo we own (never the repo's public/ images).
export function removePhotoFile(p) {
  if (p.cloudinaryId) cloudinaryDelete(p.cloudinaryId).catch((err) => console.error('[cloudinary] delete failed', err));
  if (p.blob) import('@vercel/blob').then(({ del }) => del(p.url)).catch((err) => console.error('[blob] delete failed', err));
  if (p.file) {
    const target = path.resolve(UPLOAD_DIR, p.file);
    if (target.startsWith(UPLOAD_DIR + path.sep)) fs.rm(target, { force: true }, () => {});
  }
}

// Stream a photo's original bytes (local file or remote URL).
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
