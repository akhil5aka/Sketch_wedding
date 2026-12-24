// Where photos are stored, and whether that is safe on this host.
//
// One choice for every photo (media library uploads, Instagram imports and
// client galleries). PHOTO_STORAGE=s3|cloudinary|blob|local forces one (when it
// is set up); otherwise the first that is set up of:
//   s3          Cloudflare R2 / Backblaze B2 / AWS S3 (S3_* variables)
//   cloudinary  CLOUDINARY_URL
//   blob        Vercel Blob (BLOB_READ_WRITE_TOKEN, with the Upstash database)
//   local       the server's own disk (UPLOAD_DIR, ORIGINALS_DIR)
// GALLERY_STORAGE overrides the choice for client galleries only.
//
// Local disk is only safe when it outlives restarts and deploys. diskRisk()
// decides that from the environment, so uploads to a disk that is going to be
// wiped fail with a clear message instead of turning into broken images later.
import path from 'node:path';
import { STORAGE, DATA_DIR, UPLOAD_DIR, VOLUME_DIR } from './db.js';
import { s3Enabled } from './s3.js';
import { cloudinaryEnabled } from './cloudinary.js';

const yes = (v) => /^(1|true|yes|on)$/i.test(String(v || '').trim());
const norm = (v) => String(v || '').trim().toLowerCase();

export const blobEnabled = () => STORAGE === 'redis' && Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const DRIVERS = { s3: () => s3Enabled, cloudinary: () => cloudinaryEnabled, blob: blobEnabled, local: () => !process.env.VERCEL };
export const DRIVER_LABEL = { s3: 'Cloudflare R2 / S3', cloudinary: 'Cloudinary', blob: 'Vercel Blob', local: "the server's disk" };

function pick(...vars) {
  for (const v of vars) {
    const forced = norm(process.env[v]);
    if (forced && DRIVERS[forced]?.()) return forced;
  }
  return ['s3', 'cloudinary', 'blob'].find((k) => DRIVERS[k]()) || 'local';
}
// Site photos (media library, Instagram imports).
export const photoStorage = () => pick('PHOTO_STORAGE');
// Client-gallery photos (WebPs, previews and private originals).
export const galleryStorage = () => pick('GALLERY_STORAGE', 'PHOTO_STORAGE');

for (const [v, get] of [['PHOTO_STORAGE', photoStorage], ['GALLERY_STORAGE', galleryStorage]]) {
  if (process.env[v] && get() !== norm(process.env[v])) console.warn(`[storage] ${v}=${process.env[v]} is not set up: using ${get()}.`);
}

// Originals live outside UPLOAD_DIR (which is served publicly at /uploads).
const inside = (dir, parent) => dir === parent || dir.startsWith(parent + path.sep);
export const ORIGINALS_DIR = (() => {
  const wanted = path.resolve(process.env.ORIGINALS_DIR || path.join(DATA_DIR, 'originals'));
  return inside(wanted, UPLOAD_DIR) ? path.join(path.dirname(UPLOAD_DIR), `${path.basename(UPLOAD_DIR)}-originals`) : wanted;
})();

// Which hosting platform this is (from the variables each one sets).
export function hostOf(env = process.env) {
  if (env.VERCEL) return 'vercel';
  if (env.RENDER) return 'render';
  if (env.RAILWAY_ENVIRONMENT || env.RAILWAY_ENVIRONMENT_NAME || env.RAILWAY_PROJECT_ID || env.RAILWAY_SERVICE_ID || env.RAILWAY_VOLUME_MOUNT_PATH) return 'railway';
  if (env.FLY_APP_NAME) return 'fly';
  return '';
}

const SETUP = 'set up photo storage: Cloudflare R2 (S3_* variables, recommended) or CLOUDINARY_URL.';
const FIX = `S${SETUP.slice(1)}`;

// Pure decision (tested with injected values). Returns
//   { persistent, level: 'ok' | 'warn' | 'block', reason, message }
// level 'block': uploads to the local disk are refused (the disk is known to be
// wiped while the database keeps pointing at the files).
export function diskRisk({ env = process.env, database = STORAGE, driver, dirs = [], volume = '' } = {}) {
  const ok = (reason) => ({ persistent: true, level: 'ok', reason, message: '' });
  if (driver && driver !== 'local') return ok(`Photos are stored on ${DRIVER_LABEL[driver] || driver}.`);
  if (yes(env.PERSISTENT_UPLOADS)) return ok("PERSISTENT_UPLOADS=1: the server's disk is marked as permanent.");
  const vol = volume ? path.resolve(volume) : '';
  if (vol && dirs.length && dirs.every((d) => inside(path.resolve(d), vol))) {
    return ok(`Photos are saved on the persistent volume at ${vol}${env.RAILWAY_VOLUME_MOUNT_PATH && vol === path.resolve(env.RAILWAY_VOLUME_MOUNT_PATH) ? ' (Railway Volume)' : ''}.`);
  }
  const host = hostOf(env);
  const block = (message) => ({ persistent: false, level: 'block', reason: message, message });
  const warn = (message) => ({ persistent: false, level: 'warn', reason: message, message });
  if (host === 'vercel') return block(`Vercel has no permanent disk, so photos can't be saved on the server. Connect Vercel Blob (BLOB_READ_WRITE_TOKEN) or ${SETUP} See README › Deploying.`);
  if (database === 'file') {
    // The database and the photos share one disk: they are kept or lost
    // together, so there is never a record pointing at a vanished file.
    if (host === 'render' || host === 'railway') {
      return warn(
        host === 'railway'
          ? "This Railway service has no Volume, so the database and photos reset at every deploy. Add a Volume (e.g. mounted at /data) to the service — nothing else is needed. See README › Deploying."
          : "This server's disk is temporary (Render), so the database and photos reset at every deploy or restart. Add a Render Disk and set PERSISTENT_DIR to its mount path (e.g. /var/data), or use Upstash Redis plus photo storage (R2 or Cloudinary). See README › Deploying.",
      );
    }
    return ok('The database and the photos are on the same disk (DATA_DIR).');
  }
  // The database (Upstash Redis) outlives the server; photos on local disk may not.
  if (host === 'render') {
    return block(`This server's disk is temporary (Render free plan), so photos would be lost on the next restart while the database keeps pointing at them. ${FIX} With a Render Disk, set PERSISTENT_DIR to its mount path (e.g. /var/data) instead. See README › Photo storage.`);
  }
  if (host === 'railway') {
    return block(`This Railway service has no Volume, so photos saved on its disk would be lost at the next deploy. Add a Volume (e.g. mounted at /data) to the service, or ${SETUP} See README › Deploying.`);
  }
  return warn(`Photos are saved on this server's disk while the database is in Upstash Redis. If this disk is permanent (a VPS, a mounted volume), set PERSISTENT_UPLOADS=1 to confirm it. If it is wiped on restart, ${SETUP} Otherwise photos turn into broken images after a restart. See README › Photo storage.`);
}

const facts = (driver, dirs) => ({ env: process.env, database: STORAGE, driver, dirs, volume: VOLUME_DIR });
export const photoDiskRisk = () => diskRisk(facts(photoStorage(), [UPLOAD_DIR]));
export const galleryDiskRisk = () => diskRisk(facts(galleryStorage(), [UPLOAD_DIR, ORIGINALS_DIR]));

const refusal = (risk) => Object.assign(new Error(risk.message), { status: 503, expose: true });
// Throws (503, with the reason) when photos may not be stored right now.
export function assertCanStore(kind = 'photo') {
  const risk = kind === 'gallery' ? galleryDiskRisk() : photoDiskRisk();
  if (risk.level === 'block') throw refusal(risk);
}
// Express middleware form (runs before the upload body is read).
export const requireSafeStorage = (kind) => (_req, res, next) => {
  const risk = kind === 'gallery' ? galleryDiskRisk() : photoDiskRisk();
  if (risk.level === 'block') return res.status(503).json({ error: risk.message });
  next();
};

{
  const risk = photoDiskRisk();
  if (risk.level !== 'ok') console.warn(`[storage] ${risk.message}`);
}
