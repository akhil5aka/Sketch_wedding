// Optional photo storage on Cloudinary (used on hosts whose disk is wiped on
// restart, e.g. Render's free plan). Enabled by CLOUDINARY_URL in the form
// cloudinary://<api_key>:<api_secret>@<cloud_name>. Uses the REST API directly.
import crypto from 'node:crypto';

const parsed = (() => {
  try {
    const u = new URL(process.env.CLOUDINARY_URL || '');
    if (u.protocol !== 'cloudinary:') return null;
    return { key: decodeURIComponent(u.username), secret: decodeURIComponent(u.password), cloud: u.hostname };
  } catch {
    return null;
  }
})();

export const cloudinaryEnabled = Boolean(parsed);
const FOLDER = process.env.CLOUDINARY_FOLDER || 'sketch-wedding';

function sign(params) {
  const base = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return crypto.createHash('sha1').update(base + parsed.secret).digest('hex');
}

async function call(action, params, file, resource = 'image') {
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const form = new FormData();
  for (const [k, v] of Object.entries(signed)) form.append(k, String(v));
  form.append('api_key', parsed.key);
  form.append('signature', sign(signed));
  if (file) form.append('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${parsed.cloud}/${resource}/${action}`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Cloudinary ${action} failed (${res.status})`);
  return data;
}

// Returns { url, publicId }
export async function cloudinaryUpload(file) {
  const out = await call('upload', { folder: FOLDER }, file);
  return { url: out.secure_url, publicId: out.public_id };
}

export const cloudinaryDelete = (publicId) => call('destroy', { public_id: publicId });

// A private (signed-URL only) raw file, overwritten on each upload with the same name.
export const cloudinaryUploadRaw = (buffer, name) =>
  call('upload', { folder: `${FOLDER}/backups`, public_id: name, type: 'authenticated', overwrite: 'true' }, { buffer, mimetype: 'application/json', originalname: name }, 'raw');

// Private originals of client-gallery photos: stored byte-for-byte as an
// 'authenticated' raw file (no public URL), fetched back through the signed
// private download API. Returns { publicId }.
export async function cloudinaryUploadPrivate(buffer, name, mimetype) {
  const out = await call('upload', { folder: `${FOLDER}/originals`, public_id: name, type: 'authenticated' }, { buffer, mimetype, originalname: name }, 'raw');
  return { publicId: out.public_id };
}

export const cloudinaryDeletePrivate = (publicId) => call('destroy', { public_id: publicId, type: 'authenticated' }, null, 'raw');

// Signed, short-lived URL that downloads a private raw file (Cloudinary's
// "private_download_url"). Only ever fetched server-side.
export function cloudinaryPrivateUrl(publicId) {
  const params = { public_id: publicId, type: 'authenticated', attachment: 'true', expires_at: Math.floor(Date.now() / 1000) + 600, timestamp: Math.floor(Date.now() / 1000) };
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: parsed.key, signature: sign(params) });
  return `https://api.cloudinary.com/v1_1/${parsed.cloud}/raw/download?${q}`;
}

/* ---------- direct browser uploads (client galleries) ---------- */

export const CLOUDINARY_FOLDER = FOLDER;
// Cloudinary's free plan refuses files over 10 MB.
export const cloudinaryMaxBytes = Math.max(1, Number(process.env.CLOUDINARY_MAX_MB) || 10) * 1024 * 1024;

// Signed form fields for one browser upload straight to Cloudinary, of a file
// whose public_id we choose. resource: 'image' | 'raw'. Cloudinary accepts a
// signature for one hour after its timestamp.
export function cloudinaryDirectTarget(resource, params) {
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const fields = { ...Object.fromEntries(Object.entries(signed).map(([k, v]) => [k, String(v)])), api_key: parsed.key, signature: sign(signed) };
  return { method: 'POST', url: `https://api.cloudinary.com/v1_1/${parsed.cloud}/${resource}/upload`, fields };
}

// Public delivery URL of an image uploaded with a known public_id.
export const cloudinaryImageUrl = (publicId, format) => `https://res.cloudinary.com/${parsed.cloud}/image/upload/${publicId}.${format}`;
