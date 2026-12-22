// Instagram → wedding stories.
//
// Uses the official "Instagram API with Instagram Login" (Business or Creator
// accounts). The site polls the account's feed, and every new post becomes a
// story: the caption gives the names, place and text, the photos (all of a
// carousel) are copied into the media library, because Instagram's own image
// links expire.
//
// The access token comes from the admin panel (stored in the database, never
// sent back to the browser) or from INSTAGRAM_ACCESS_TOKEN. Long-lived tokens
// last 60 days; this module renews them weekly.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { imageSize } from 'image-size';
import { db, save, refresh, newId, uniqueSlug, UPLOAD_DIR, STORAGE } from './db.js';
import { cloudinaryEnabled, cloudinaryUpload } from './cloudinary.js';
import { orientationOf, STORY_CATEGORIES } from '../src/shared/sections.js';

const GRAPH = (process.env.INSTAGRAM_GRAPH_URL || 'https://graph.instagram.com').replace(/\/+$/, '');
const API_VERSION = 'v22.0';
const SYNC_EVERY_MS = Math.max(5, Number(process.env.INSTAGRAM_SYNC_MINUTES) || 30) * 60 * 1000;
const REFRESH_AFTER_MS = 7 * 24 * 3600 * 1000;
const POSTS_PER_SYNC = 25;
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

export const DEFAULT_IG = { mode: 'all', hashtag: '#sketchstory', autoPublish: false, category: 'Wedding' };

const ig = () => {
  const d = db();
  d.meta = d.meta || {};
  d.meta.instagram = { ...DEFAULT_IG, imported: {}, ...d.meta.instagram };
  return d.meta.instagram;
};
const tokenOf = (s) => s.token || process.env.INSTAGRAM_ACCESS_TOKEN || '';

/* ----------------------------- Graph API ----------------------------- */

async function graph(pathname, params) {
  const url = new URL(pathname.startsWith('http') ? pathname : `${GRAPH}${pathname}`);
  for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, v);
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const msg = data?.error?.message || `Instagram request failed (${res.status})`;
    const err = new Error(data?.error?.code === 190 ? `Instagram token is invalid or expired: ${msg}` : msg);
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

export const fetchProfile = (token) => graph(`/${API_VERSION}/me`, { fields: 'user_id,username', access_token: token });

async function fetchRecent(token) {
  const data = await graph(`/${API_VERSION}/me/media`, {
    fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}',
    limit: String(POSTS_PER_SYNC),
    access_token: token,
  });
  return Array.isArray(data.data) ? data.data : [];
}

// Long-lived tokens can be renewed once they are a day old; each renewal
// gives another 60 days.
async function maybeRefreshToken(s) {
  if (!s.token) return;
  const last = Date.parse(s.refreshedAt || s.connectedAt || 0);
  if (Date.now() - last < REFRESH_AFTER_MS) return;
  try {
    const out = await graph('/refresh_access_token', { grant_type: 'ig_refresh_token', access_token: s.token });
    if (out.access_token) {
      s.token = out.access_token;
      s.refreshedAt = new Date().toISOString();
      if (out.expires_in) s.expiresAt = new Date(Date.now() + out.expires_in * 1000).toISOString();
      await save();
    }
  } catch (err) {
    console.error('[instagram] token refresh failed:', err.message);
  }
}

/* ----------------------------- captions ----------------------------- */

const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu;
const MENTION = /(^|\s)@[\w.]+/g;
const EDGE = String.raw`(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|[\s|•·–—:,.-])+`;
const EDGE_SYMBOLS = new RegExp(`^${EDGE}|${EDGE}$`, 'gu');
const tidy = (line) => line.replace(HASHTAG, '$1').replace(MENTION, '$1').replace(EDGE_SYMBOLS, '').replace(/\s{2,}/g, ' ').trim();

export function parseCaption(caption = '') {
  const lines = String(caption).replace(/\r\n/g, '\n').split('\n');
  let location = '';
  const kept = [];
  for (const raw of lines) {
    // "📍 Kochi" / "Location: Kochi" lines give the place.
    const pin = raw.match(/^\s*(?:📍|location\s*[:-])\s*(.+)$/iu);
    if (pin && !location) {
      location = tidy(pin[1]);
      continue;
    }
    kept.push(raw);
  }
  // Drop hashtag-only lines and trailing hashtag blocks.
  const body = kept
    .map((l) => l.replace(HASHTAG, '$1').replace(/[ \t]+$/g, ''))
    .filter((l, i, arr) => l.trim() || (i > 0 && arr[i - 1].trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const firstLine = tidy(body.split('\n').find((l) => tidy(l)) || '');
  // "Anna & Rahul | Kochi" → names + place
  let couple = firstLine;
  const parts = firstLine.split(/\s+[|•·]\s+|\s+[–—]\s+/);
  if (parts.length > 1) {
    couple = parts[0].trim();
    if (!location) location = parts.slice(1).join(', ').trim();
  }
  if (couple.length > 70) couple = couple.slice(0, 67).replace(/\s+\S*$/, '') + '…';
  // The text: everything after the first line, or the whole caption if it is one line.
  const rest = body.split('\n').slice(1).join('\n').trim();
  const text = rest || (paragraphs.length > 1 ? paragraphs.slice(1).join('\n\n') : '');
  const flat = (text || body).replace(/\s+/g, ' ').trim();
  const excerpt = flat.length > 220 ? flat.slice(0, 217).replace(/\s+\S*$/, '') + '…' : flat;
  return { couple, location: location.slice(0, 200), body: text, excerpt };
}

const hasTag = (caption, tag) => {
  const t = String(tag || '').replace(/^#/, '').toLowerCase();
  if (!t) return true;
  return (String(caption || '').match(/#[\p{L}\p{N}_]+/gu) || []).some((h) => h.slice(1).toLowerCase() === t);
};

/* ----------------------------- photos ----------------------------- */

const MEDIA_HOSTS = ['cdninstagram.com', 'fbcdn.net'];
function allowedMediaUrl(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && !(process.env.INSTAGRAM_GRAPH_URL && url.host === new URL(GRAPH).host)) return false;
    if (process.env.INSTAGRAM_GRAPH_URL && url.host === new URL(GRAPH).host) return true;
    return MEDIA_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h));
  } catch {
    return false;
  }
}

const EXT = { jpg: '.jpg', png: '.png', webp: '.webp', gif: '.gif', avif: '.avif' };
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };

async function importImage(url, alt) {
  if (!allowedMediaUrl(url)) throw new Error('unexpected image host');
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`image download failed (${res.status})`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error('image too large');
  const { width, height, type } = imageSize(buffer);
  if (!width || !height || !EXT[type]) throw new Error('not an image');
  let stored;
  if (cloudinaryEnabled) {
    const cloud = await cloudinaryUpload({ buffer, mimetype: MIME[type], originalname: `instagram${EXT[type]}` });
    stored = { url: cloud.url, file: null, cloudinaryId: cloud.publicId };
  } else if (STORAGE === 'redis' && process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import('@vercel/blob');
    const blob = await put(`instagram${EXT[type]}`, buffer, { access: 'public', addRandomSuffix: true, contentType: MIME[type] });
    stored = { url: blob.url, file: null, blob: true };
  } else {
    const file = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${EXT[type]}`;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, file), buffer);
    stored = { url: `/uploads/${file}`, file };
  }
  const photo = {
    id: newId(),
    ...stored,
    alt: alt.slice(0, 200),
    width,
    height,
    ratio: +(width / height).toFixed(4),
    orientation: orientationOf(width / height),
    source: 'instagram',
    createdAt: new Date().toISOString(),
  };
  db().photos.push(photo);
  return photo;
}

const imageUrlsOf = (m) => {
  const items = m.media_type === 'CAROUSEL_ALBUM' && m.children?.data?.length ? m.children.data : [m];
  return items.map((c) => (c.media_type === 'VIDEO' ? c.thumbnail_url : c.media_url)).filter(Boolean);
};

/* ----------------------------- sync ----------------------------- */

async function importPost(m, s) {
  const info = parseCaption(m.caption);
  const date = (m.timestamp || '').slice(0, 10);
  const couple = info.couple || `Instagram post ${date}`;
  const photos = [];
  for (const [i, url] of imageUrlsOf(m).entries()) {
    try {
      photos.push(await importImage(url, `${couple} ${i + 1}`.trim()));
    } catch (err) {
      console.error('[instagram] photo skipped:', m.id, err.message);
    }
  }
  if (!photos.length) throw new Error('no photos could be downloaded');
  const d = db();
  const now = new Date().toISOString();
  const story = {
    id: newId(),
    couple,
    title: '',
    slug: uniqueSlug(couple, d.stories),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    location: info.location,
    category: STORY_CATEGORIES.includes(s.category) ? s.category : 'Wedding',
    excerpt: info.excerpt,
    body: info.body,
    coverId: (photos.find((p) => p.orientation === 'portrait') || photos[0]).id,
    bannerId: (photos.find((p) => p.orientation === 'landscape') || photos[0]).id,
    gallery: photos.map((p) => ({ id: newId(), photoId: p.id, size: 'auto', align: 'center', fit: 'cover', focusX: 50, focusY: 50, caption: '' })),
    published: Boolean(s.autoPublish),
    instagram: { id: m.id, permalink: m.permalink || '', postedAt: m.timestamp || '' },
    createdAt: now,
    updatedAt: now,
  };
  d.stories.push(story);
  return story;
}

let running = null;

// Fetch the newest posts and turn the ones not seen before into stories.
export function syncInstagram() {
  if (running) return running;
  running = (async () => {
    await refresh();
    const s = ig();
    const token = tokenOf(s);
    if (!token) throw Object.assign(new Error('Instagram is not connected yet.'), { status: 400, expose: true });
    await maybeRefreshToken(s);
    const created = [];
    let skipped = 0;
    try {
      const media = await fetchRecent(tokenOf(s));
      // Oldest first, so stories are created in posting order.
      for (const m of media.slice().reverse()) {
        if (s.imported[m.id]) continue;
        if (s.mode === 'hashtag' && !hasTag(m.caption, s.hashtag)) {
          skipped++;
          continue;
        }
        try {
          const story = await importPost(m, s);
          s.imported[m.id] = story.id;
          created.push({ id: story.id, couple: story.couple, published: story.published, photoCount: story.gallery.length });
        } catch (err) {
          console.error('[instagram] post skipped:', m.id, err.message);
        }
      }
      s.lastSync = new Date().toISOString();
      s.lastError = '';
    } catch (err) {
      s.lastError = err.message;
      s.lastSync = new Date().toISOString();
      await save();
      throw Object.assign(err, { status: 502, expose: true });
    }
    await save();
    if (created.length) console.log(`[instagram] imported ${created.length} post(s)`);
    return { created, skipped };
  })().finally(() => {
    running = null;
  });
  return running;
}

// Mark the posts already on the account as seen, so only future posts are
// imported (used when connecting with "only new posts").
export async function markExistingAsSeen() {
  const s = ig();
  const media = await fetchRecent(tokenOf(s));
  for (const m of media) if (!s.imported[m.id]) s.imported[m.id] = 'skipped';
  await save();
  return media.length;
}

/* ----------------------------- admin view ----------------------------- */

export function instagramStatus() {
  const s = ig();
  const storyIds = new Set(db().stories.map((x) => x.id));
  const imported = Object.values(s.imported).filter((id) => storyIds.has(id)).length;
  return {
    connected: Boolean(tokenOf(s)),
    fromEnv: !s.token && Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
    username: s.username || '',
    connectedAt: s.connectedAt || '',
    expiresAt: s.expiresAt || '',
    lastSync: s.lastSync || '',
    lastError: s.lastError || '',
    imported,
    autoSync: !process.env.VERCEL,
    syncEveryMinutes: SYNC_EVERY_MS / 60000,
    mode: s.mode,
    hashtag: s.hashtag,
    autoPublish: s.autoPublish,
    category: s.category,
  };
}

export async function connectInstagram(token) {
  const profile = await fetchProfile(token).catch((err) => {
    throw Object.assign(new Error(err.message), { status: 400, expose: true });
  });
  const s = ig();
  s.token = token;
  s.username = profile.username || '';
  s.connectedAt = new Date().toISOString();
  s.refreshedAt = s.connectedAt;
  s.expiresAt = new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString();
  s.lastError = '';
  await save();
}

export function updateInstagramOptions(b) {
  const s = ig();
  if (b.mode === 'all' || b.mode === 'hashtag') s.mode = b.mode;
  if (typeof b.hashtag === 'string') {
    const tag = b.hashtag.trim().replace(/^#*/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 60);
    s.hashtag = tag ? `#${tag}` : DEFAULT_IG.hashtag;
  }
  if (typeof b.autoPublish === 'boolean') s.autoPublish = b.autoPublish;
  if (STORY_CATEGORIES.includes(b.category)) s.category = b.category;
  return save();
}

export function disconnectInstagram() {
  const s = ig();
  delete s.token;
  s.username = '';
  s.expiresAt = '';
  s.lastError = '';
  return save();
}

// Background polling on always-on hosts (Render, a VPS, local dev).
export function startInstagramSync(ready) {
  if (process.env.VERCEL) return;
  const tick = async () => {
    try {
      await ready;
      await refresh();
      if (!tokenOf(ig())) return;
      await syncInstagram();
    } catch (err) {
      console.error('[instagram] sync failed:', err.message);
    }
  };
  setTimeout(tick, 15000).unref();
  setInterval(tick, SYNC_EVERY_MS).unref();
}
