// Is a photo's file still there? Photos kept on the server's own disk vanish
// when a host with a temporary disk (e.g. Render's free plan) restarts, while
// their records live on in the database. Those are left out of the public
// pages instead of showing as broken images. Checked lazily, cached briefly.
import fs from 'node:fs';
import { localPhotoPath } from './media.js';

const TTL = 60 * 1000;
const seen = new Map(); // file -> { ok, at }

export function photoAvailable(p) {
  if (!p) return false;
  if (!p.file) return Boolean(p.url);
  const f = localPhotoPath(p);
  if (!f) return false;
  const hit = seen.get(f);
  const now = Date.now();
  if (hit && now - hit.at < TTL) return hit.ok;
  const ok = fs.existsSync(f);
  if (seen.size > 20000) seen.clear();
  seen.set(f, { ok, at: now });
  return ok;
}

// Forget cached answers (after files were re-downloaded or deleted).
export const forgetAvailability = () => seen.clear();

// Full check, including photos stored elsewhere (Cloudinary, Blob, S3 public
// URLs): a HEAD request says whether the file still answers.
export async function photoReachable(p) {
  if (!photoAvailable(p)) return false;
  if (p.file || !/^https:\/\//.test(p.url || '')) return true;
  try {
    const res = await fetch(p.url, { method: 'HEAD', signal: AbortSignal.timeout(15000) });
    // Treat server trouble (5xx, rate limits) as "probably fine": only a clear
    // "not there" counts as broken.
    return !(res.status === 404 || res.status === 410 || res.status === 403);
  } catch {
    return true;
  }
}
