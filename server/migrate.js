// Storage status (admin → Settings) and "Move photos to cloud storage": once
// R2/S3, Cloudinary or Vercel Blob is set up, photos still saved on the
// server's disk are copied there and their records updated. Gallery originals
// stay private (private bucket / authenticated Cloudinary files).
//
//   GET  /storage        status: drivers, persistence, counts
//   POST /storage/move   one time-limited round: { moved, failed, remaining, missing }
// Owner only (team.js blocks managers). Safe to repeat: photos already in the
// cloud are skipped, and S3 keys follow the photo id so a retry overwrites.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, STORAGE, DATA_DIR, DATA_DIR_FROM, UPLOAD_DIR } from './db.js';
import { photoStorage, galleryStorage, photoDiskRisk, galleryDiskRisk, hostOf, DRIVER_LABEL, ORIGINALS_DIR } from './storage.js';
import { storePublicFile, storePrivateOriginal, removeStored, removeOriginal, mapLimit } from './media.js';
import { forgetAvailability } from './available.js';

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif' };
const extOf = (name) => (String(name || '').match(/\.([a-z0-9]{1,5})$/i)?.[1] || '').toLowerCase();
const within = (dir, file) => {
  if (!file) return null;
  const f = path.resolve(dir, file);
  return f.startsWith(dir + path.sep) ? f : null;
};
const exists = (f) => Boolean(f) && fs.existsSync(f);

const locationOf = (p) => (p.s3Key ? 's3' : p.cloudinaryId ? 'cloudinary' : p.blob ? 'blob' : p.file ? 'local' : /^https?:\/\//.test(p.url || '') ? 'web' : 'bundled');
const targetOf = (p) => (p.galleryId ? galleryStorage() : photoStorage());

// Local files of a photo that still exist on disk.
function localParts(p) {
  const main = p.file ? within(UPLOAD_DIR, p.file) : null;
  const variants = (p.variants || []).filter((v) => v.file).map((v) => ({ v, f: within(UPLOAD_DIR, v.file) }));
  const original = p.original?.file ? within(ORIGINALS_DIR, p.original.file) : null;
  return {
    main: exists(main) ? main : null,
    mainMissing: Boolean(p.file) && !exists(main),
    variants: variants.filter((x) => exists(x.f)),
    original: exists(original) ? original : null,
    originalMissing: Boolean(p.original?.file) && !exists(original),
  };
}
const movable = (p) => {
  if (targetOf(p) === 'local') return false;
  const l = localParts(p);
  return Boolean(l.main || l.variants.length || l.original);
};

export function storageStatus() {
  const photos = db().photos || [];
  const byLocation = { s3: 0, cloudinary: 0, blob: 0, local: 0, web: 0, bundled: 0 };
  let missing = 0;
  let originalsLocal = 0;
  let toMove = 0;
  for (const p of photos) {
    byLocation[locationOf(p)]++;
    const l = localParts(p);
    if (l.mainMissing || l.originalMissing) missing++;
    if (l.original) originalsLocal++;
    if (movable(p)) toMove++;
  }
  const risk = (r, driver) => ({ driver, label: DRIVER_LABEL[driver], persistent: r.persistent, level: r.level, reason: r.reason });
  return {
    database: STORAGE,
    host: hostOf() || 'unknown',
    dataDir: DATA_DIR,
    dataDirFrom: DATA_DIR_FROM,
    photos: risk(photoDiskRisk(), photoStorage()),
    galleries: risk(galleryDiskRisk(), galleryStorage()),
    counts: { total: photos.length, ...byLocation, originalsLocal },
    missing,
    toMove,
    canMove: photoStorage() !== 'local' || galleryStorage() !== 'local',
    moving: Boolean(running),
  };
}

// Copy one photo's local files to its target storage. Returns the fields to
// merge, what was created (undo on failure) and the local files to delete.
async function copyPhoto(p) {
  const where = targetOf(p);
  const l = localParts(p);
  const created = [];
  const undo = () => created.forEach((fn) => fn());
  const fields = {};
  const oldFiles = [];
  const s3 = where === 's3';
  const prefix = p.galleryId ? 'g' : 'm';
  try {
    if (l.main) {
      const ext = `.${extOf(p.file) || 'jpg'}`;
      const stored = await storePublicFile(await fs.promises.readFile(l.main), {
        base: p.name || p.alt || 'photo', ext, mime: MIME[ext.slice(1)] || 'application/octet-stream', where, prefix, ...(s3 ? { key: `${prefix}/${p.id}${ext}` } : {}),
      });
      created.push(() => removeStored(stored));
      Object.assign(fields, stored);
      oldFiles.push(l.main);
    }
    if (p.variants?.length) {
      if (where === 'cloudinary') {
        // Cloudinary resizes by URL: stored preview sizes aren't used there.
        if (fields.cloudinaryId || p.cloudinaryId) {
          fields.variants = undefined;
          oldFiles.push(...l.variants.map((x) => x.f));
        }
      } else if (l.variants.length) {
        const local = new Map(l.variants.map((x) => [x.v, x.f]));
        fields.variants = await Promise.all(
          p.variants.map(async (v) => {
            const f = local.get(v);
            if (!f) return v;
            const stored = await storePublicFile(await fs.promises.readFile(f), {
              base: `${p.name || 'photo'}-${v.w}w`, ext: '.webp', mime: 'image/webp', where, prefix, ...(s3 ? { key: `${prefix}/${p.id}-${v.w}w.webp` } : {}),
            });
            created.push(() => removeStored(stored));
            oldFiles.push(f);
            return { w: v.w, ...stored };
          }),
        );
      }
    }
    if (l.original) {
      const o = p.original;
      const ext = o.ext || extOf(o.name) || extOf(o.file) || 'jpg';
      const stored = await storePrivateOriginal(await fs.promises.readFile(l.original), `.${ext}`, o.mime || MIME[ext] || 'application/octet-stream', {
        where, ...(s3 ? { key: `originals/${p.id}.${ext}` } : {}),
      });
      created.push(() => removeOriginal(stored));
      const { file: _file, ...rest } = o;
      fields.original = { ...rest, ...stored };
      oldFiles.push(l.original);
    }
  } catch (err) {
    undo();
    throw err;
  }
  return { fields, undo, oldFiles, snapshot: { file: p.file, original: p.original?.file, variants: (p.variants || []).map((v) => v.file).join() } };
}

let running = null;

// One round of moving, bounded in time; call again while `remaining` > 0.
export function movePhotosToCloud({ budgetMs = 20000, concurrency = 3 } = {}) {
  if (running) return running;
  running = (async () => {
    const deadline = Date.now() + budgetMs;
    const todo = db().photos.filter(movable).map((p) => p.id);
    const out = { moved: 0, failed: 0, errors: [] };
    const toDelete = [];
    await mapLimit(todo, concurrency, async (id) => {
      if (Date.now() > deadline) return;
      const p = db().photos.find((x) => x.id === id);
      if (!p || !movable(p)) return;
      try {
        const { fields, undo, oldFiles, snapshot } = await copyPhoto(p);
        // The photo may have been deleted or replaced while it was copied.
        const live = db().photos.find((x) => x.id === id);
        if (!live || live.file !== snapshot.file || live.original?.file !== snapshot.original || (live.variants || []).map((v) => v.file).join() !== snapshot.variants) {
          undo();
          return;
        }
        for (const [k, v] of Object.entries(fields)) {
          if (v === undefined) delete live[k];
          else live[k] = v;
        }
        // Fields of the old location that no longer apply.
        if (fields.url && !fields.file) live.file = null;
        toDelete.push(...oldFiles);
        out.moved++;
      } catch (err) {
        out.failed++;
        if (out.errors.length < 5) out.errors.push(`${p.name || p.alt || p.id}: ${err.message}`);
        console.error('[storage move]', id, err.message);
      }
    });
    if (out.moved) {
      await save();
      // Local copies go only once the database points at the new files.
      await Promise.all(toDelete.map((f) => fs.promises.rm(f, { force: true }).catch(() => {})));
      forgetAvailability();
    }
    return { ...out, remaining: db().photos.filter(movable).length, missing: storageStatus().missing };
  })().finally(() => {
    running = null;
  });
  return running;
}

export function storageRoutes(r) {
  r.get('/storage', (_req, res) => res.json(storageStatus()));
  r.post('/storage/move', async (_req, res, next) => {
    try {
      if (!storageStatus().canMove) return res.status(400).json({ error: 'Set up cloud photo storage first (Cloudflare R2 S3_* variables or CLOUDINARY_URL), then restart the server.' });
      const out = await movePhotosToCloud();
      res.json({ ...out, status: storageStatus() });
    } catch (err) {
      next(err);
    }
  });
}
