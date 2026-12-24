import express from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { db, save, flush, refresh, newId, uniqueSlug, ROOT, UPLOAD_DIR } from './db.js';
import { seedIfEmpty, DEFAULT_SETTINGS, SEED_VIDEOS } from './seed.js';
import { renderSeo, sitemap, robots, originFor } from './seo.js';
import { applySeo } from './html.js';
import { erpRouter } from './erp.js';
import { upload, photoFromUpload, removePhotoFile, ALLOWED, photoOut } from './media.js';
import { requireSafeStorage, photoStorage, blobEnabled, hostOf } from './storage.js';
import { storageRoutes } from './migrate.js';
import { login, logout, me, requireAdmin } from './auth.js';
import { clientRouter } from './client.js';
import { publicExtras, adminExtras, publicLocations } from './extras.js';
import { teamRouter, permissions } from './team.js';
import { startDailyJobs } from './reminders.js';
import { notify } from './notify.js';
import { LEAD_SOURCES, channelOf } from '../src/shared/erp.js';
import { syncInstagram, instagramStatus, connectInstagram, updateInstagramOptions, disconnectInstagram, markExistingAsSeen, startInstagramSync, repairInstagramImages, refreshInstagramStats, fillFromInstagram } from './instagram.js';
import { photoAvailable } from './available.js';
import { SECTIONS, SIZES, ALIGNS, FITS, orientationOf, STORY_CATEGORIES } from '../src/shared/sections.js';

const PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 4000;

const VERCEL = Boolean(process.env.VERCEL);

const ready = (async () => {
  await refresh();
  await seedIfEmpty();
  // One-time upgrade for databases created before videos existed.
  if (!db().meta?.videosMigrated) {
    const old = db().settings.featuredVideo;
    db().videos = db().videos?.length ? db().videos : SEED_VIDEOS.map((v) => ({ id: newId(), ...v, youtubeId: old || v.youtubeId, createdAt: new Date().toISOString() }));
    delete db().settings.featuredVideo;
    db().meta = { ...db().meta, videosMigrated: true };
    await save();
  }
})();

const app = express();
app.disable('x-powered-by');
// Photos and zips are already compressed: never gzip them (and keep Range working).
app.use(compression({ filter: (req, res) => !/^(image|video|audio)\/|zip|octet-stream/i.test(String(res.getHeader('Content-Type') || '')) && compression.filter(req, res) }));
// Behind the platform's proxy (Vercel, Render, Railway, Fly) the client's IP
// comes from X-Forwarded-For; TRUST_PROXY overrides (e.g. 1 behind nginx).
if (process.env.TRUST_PROXY || VERCEL || hostOf()) app.set('trust proxy', process.env.TRUST_PROXY || (VERCEL ? true : 1));

// Load the latest data before each request, and hold the response until any
// change it made is stored (a serverless function may be frozen right after
// it responds).
app.use(async (req, res, next) => {
  try {
    await ready;
    await refresh();
  } catch (err) {
    return next(err);
  }
  const end = res.end.bind(res);
  res.end = (...args) => {
    flush().catch((err) => console.error('[db] save failed', err)).finally(() => end(...args));
    return res;
  };
  next();
});
// Restoring a backup sends the whole database; everything else is small.
const smallJson = express.json({ limit: '2mb' });
app.use((req, res, next) => (req.path === '/api/admin/restore' ? next() : smallJson(req, res, next)));

/* ----------------------------- helpers ----------------------------- */

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const text = (v, max = 50000) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').slice(0, max) : '');
const bool = (v) => v === true || v === 'true';
const num = (v, min, max, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
const dateStr = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const photoById = (id) => db().photos.find((p) => p.id === id);
// A photo to show on a public page: it exists and its file is still there.
const livePhoto = (id) => {
  const p = id && photoById(id);
  return p && photoAvailable(p) ? p : null;
};
const notFound = (res, what = 'Not found') => res.status(404).json({ error: what });

function cleanPlacement(x) {
  if (!x || typeof x !== 'object' || !photoById(x.photoId)) return null;
  return {
    id: typeof x.id === 'string' && x.id.length <= 64 ? x.id : newId(),
    photoId: x.photoId,
    size: oneOf(x.size, SIZES, 'auto'),
    align: oneOf(x.align, ALIGNS, 'center'),
    fit: oneOf(x.fit, FITS, 'cover'),
    focusX: num(x.focusX, 0, 100, 50),
    focusY: num(x.focusY, 0, 100, 50),
    caption: str(x.caption, 300),
  };
}
const cleanPlacements = (arr, max = 500) => (Array.isArray(arr) ? arr.map(cleanPlacement).filter(Boolean).slice(0, max) : []);

function cleanBlocks(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const b of arr.slice(0, 300)) {
    if (!b || typeof b !== 'object') continue;
    const id = typeof b.id === 'string' && b.id.length <= 64 ? b.id : newId();
    if (b.type === 'heading' || b.type === 'paragraph') out.push({ id, type: b.type, text: text(b.text, 20000) });
    else if (b.type === 'quote') out.push({ id, type: 'quote', text: text(b.text, 2000), cite: str(b.cite, 200) });
    else if (b.type === 'image') {
      const item = cleanPlacement(b.item);
      if (item) out.push({ id, type: 'image', item });
    } else if (b.type === 'gallery') out.push({ id, type: 'gallery', items: cleanPlacements(b.items, 100) });
  }
  return out;
}

const resolve = (items) => (items || []).map((pl) => ({ ...pl, photo: photoOut(livePhoto(pl.photoId)) })).filter((pl) => pl.photo);
const resolveBlocks = (blocks) =>
  (blocks || [])
    .map((b) => {
      if (b.type === 'image') {
        const [item] = resolve([b.item]);
        return item ? { ...b, item } : null;
      }
      if (b.type === 'gallery') return { ...b, items: resolve(b.items) };
      return b;
    })
    .filter(Boolean);

const storySummary = (s) => ({
  id: s.id, slug: s.slug, couple: s.couple, title: s.title, date: s.date, location: s.location,
  category: s.category, excerpt: s.excerpt, published: s.published,
  cover: photoOut(livePhoto(s.coverId)) || resolve(s.gallery)[0]?.photo || null,
  photoCount: s.gallery.length,
  fromInstagram: Boolean(s.instagram),
});
const postSummary = (p) => ({
  id: p.id, slug: p.slug, title: p.title, excerpt: p.excerpt, tags: p.tags, published: p.published,
  publishedAt: p.publishedAt, updatedAt: p.updatedAt, cover: photoOut(livePhoto(p.coverId)),
});
const byDateDesc = (a, b) => String(b).localeCompare(String(a));

/* ----------------------------- public API ----------------------------- */

const api = express.Router();

api.get('/site', (_req, res) => {
  // Always ask again: a new homepage fill must show on the next page load.
  res.set('Cache-Control', 'no-cache');
  const d = db();
  const sections = {};
  for (const key of Object.keys(SECTIONS)) sections[key] = resolve(d.sections[key]);
  res.json({
    settings: { ...DEFAULT_SETTINGS, ...d.settings },
    sections,
    hasPackages: d.packages.some((p) => p.published),
    hasReviews: d.reviews.some((r) => r.approved),
    locations: publicLocations().slice(0, 12).map((l) => ({ slug: l.slug, name: l.name })),
  });
});

api.get('/stories', (_req, res) => {
  res.json(db().stories.filter((s) => s.published).sort((a, b) => byDateDesc(a.date, b.date)).map(storySummary));
});

api.get('/stories/:slug', (req, res) => {
  const list = db().stories.filter((s) => s.published).sort((a, b) => byDateDesc(a.date, b.date));
  const i = list.findIndex((s) => s.slug === req.params.slug);
  if (i < 0) return notFound(res, 'Story not found');
  const s = list[i];
  res.json({
    ...storySummary(s),
    body: s.body,
    banner: photoOut(livePhoto(s.bannerId)) || storySummary(s).cover,
    gallery: resolve(s.gallery),
    prev: list[i - 1] ? { slug: list[i - 1].slug, couple: list[i - 1].couple } : null,
    next: list[i + 1] ? { slug: list[i + 1].slug, couple: list[i + 1].couple } : null,
  });
});

api.get('/videos', (_req, res) => res.json(db().videos));

// Newest uploads from the studio's YouTube channel, read from YouTube's public
// feed (no API key needed). Cached for 30 minutes.
const channelCache = new Map();
const xmlText = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
api.get('/channel', async (_req, res) => {
  const id = String({ ...DEFAULT_SETTINGS, ...db().settings }.youtubeChannelId || '').trim();
  res.set('Cache-Control', 'public, max-age=600');
  if (!/^UC[\w-]{22}$/.test(id)) return res.json([]);
  const hit = channelCache.get(id);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return res.json(hit.videos);
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`feed ${r.status}`);
    const xml = await r.text();
    const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
      .map(([, e]) => ({
        youtubeId: e.match(/<yt:videoId>([^<]+)/)?.[1],
        title: xmlText(e.match(/<media:title>([^<]*)/)?.[1] || ''),
        published: e.match(/<published>([^<]+)/)?.[1] || '',
      }))
      .filter((v) => v.youtubeId)
      // Shorts aren't flagged in the feed; keep everything, newest first.
      .sort((a, b) => b.published.localeCompare(a.published))
      .map((v) => ({ ...v, id: v.youtubeId }));
    channelCache.set(id, { at: Date.now(), videos });
    res.json(videos);
  } catch (err) {
    console.error('[channel]', err.message);
    res.json(hit?.videos || []);
  }
});

api.get('/posts', (_req, res) => {
  res.json(db().posts.filter((p) => p.published).sort((a, b) => byDateDesc(a.publishedAt, b.publishedAt)).map(postSummary));
});

api.get('/posts/:slug', (req, res) => {
  const list = db().posts.filter((p) => p.published).sort((a, b) => byDateDesc(a.publishedAt, b.publishedAt));
  const i = list.findIndex((p) => p.slug === req.params.slug);
  if (i < 0) return notFound(res, 'Post not found');
  const p = list[i];
  res.json({
    ...postSummary(p),
    blocks: resolveBlocks(p.blocks),
    prev: list[i + 1] ? { slug: list[i + 1].slug, title: list[i + 1].title } : null,
    next: list[i - 1] ? { slug: list[i - 1].slug, title: list[i - 1].title } : null,
  });
});

const enquiryHits = new Map();
api.post('/enquiries', (req, res) => {
  const b = req.body || {};
  if (str(b.website)) return res.json({ ok: true }); // honeypot field: bots fill it, humans never see it
  const now = Date.now();
  const hits = (enquiryHits.get(req.ip) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (hits.length >= 5) return res.status(429).json({ error: 'Too many enquiries from this connection. Please call or email us instead.' });
  const e = {
    id: newId(),
    name: str(b.name, 120),
    email: str(b.email, 200),
    phone: str(b.phone, 40),
    eventDate: dateStr(b.eventDate),
    location: str(b.location, 200),
    message: text(b.message, 5000).trim(),
    source: LEAD_SOURCES.includes(b.source) ? b.source : '',
    utm: b.utm && typeof b.utm === 'object' ? { source: str(b.utm.source, 80), medium: str(b.utm.medium, 80), campaign: str(b.utm.campaign, 120) } : {},
    referrer: str(b.referrer, 120),
    landing: str(b.landing, 200),
    packageId: db().packages.some((p) => p.id === b.packageId) ? b.packageId : null,
    read: false,
    createdAt: new Date().toISOString(),
  };
  if (!e.name) return res.status(400).json({ error: 'Please tell us your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email) && !e.phone) return res.status(400).json({ error: 'Please add a valid email or phone number.' });
  hits.push(now);
  enquiryHits.set(req.ip, hits);
  db().enquiries.unshift(e);
  db().enquiries = db().enquiries.slice(0, 5000);
  save();
  const pkg = e.packageId && db().packages.find((p) => p.id === e.packageId);
  notify('enquiry', `New enquiry from ${e.name}`, [e.eventDate && `Date: ${e.eventDate}`, e.location && `Venue: ${e.location}`, pkg && `Package: ${pkg.name}`, `Found us via: ${channelOf(e)}`, e.phone && `Phone: ${e.phone}`, e.email && `Email: ${e.email}`, e.message && `\n${e.message}`].filter(Boolean).join('\n'), 'enquiries');
  res.status(201).json({ ok: true });
});

api.use('/client', clientRouter());
api.use(publicExtras(storySummary));

api.post('/auth/login', login);
api.post('/auth/logout', logout);
api.get('/auth/me', me);

/* ----------------------------- admin API ----------------------------- */

const admin = express.Router();
admin.use(requireAdmin);
admin.use(permissions);
admin.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

admin.get('/stats', (_req, res) => {
  const d = db();
  res.json({
    photos: d.photos.length,
    stories: d.stories.length,
    publishedStories: d.stories.filter((s) => s.published).length,
    posts: d.posts.length,
    publishedPosts: d.posts.filter((p) => p.published).length,
    enquiries: d.enquiries.length,
    unread: d.enquiries.filter((e) => !e.read).length,
    recentEnquiries: d.enquiries.slice(0, 5),
  });
});

// --- settings
const withLogo = (s) => ({ ...s, logoUrl: photoById(s.logoId)?.url || '' });
admin.get('/settings', (_req, res) => res.json(withLogo({ ...DEFAULT_SETTINGS, ...db().settings })));
admin.put('/settings', (req, res) => {
  const b = req.body || {};
  // Fields left out keep their current value, so a partial save can't blank the rest.
  const current = { ...DEFAULT_SETTINGS, ...db().settings };
  const out = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (!(key in b)) {
      out[key] = current[key] ?? '';
      continue;
    }
    const long = ['introText', 'aboutText', 'filmsText', 'seoDescription', 'seoKeywords', 'bankDetails', 'quoteTerms', 'businessAddress', 'packagesIntro'].includes(key);
    out[key] = long ? text(b[key], 20000) : str(b[key], 500);
  }
  out.siteUrl = /^https?:\/\/[^\s/]+/.test(out.siteUrl) ? out.siteUrl.replace(/\/+$/, '') : '';
  if (!photoById(out.logoId)) out.logoId = '';
  db().settings = out;
  save();
  res.json(withLogo(out));
});

// --- photos
function usageOf(photoId) {
  const d = db();
  const where = [];
  for (const [key, items] of Object.entries(d.sections)) {
    if (items.some((x) => x.photoId === photoId)) where.push(SECTIONS[key]?.label || key);
  }
  for (const s of d.stories) {
    if (s.coverId === photoId || s.bannerId === photoId || s.gallery.some((x) => x.photoId === photoId)) where.push(`Story: ${s.couple}`);
  }
  for (const p of d.posts) {
    const inBlocks = p.blocks.some((b) => (b.type === 'image' && b.item.photoId === photoId) || (b.type === 'gallery' && b.items.some((x) => x.photoId === photoId)));
    if (p.coverId === photoId || inBlocks) where.push(`Post: ${p.title}`);
  }
  if (d.settings.logoId === photoId) where.push('Logo (quotations)');
  return where;
}

admin.get('/photos', (_req, res) => {
  res.json(
    db()
      .photos.filter((p) => !p.galleryId)
      .reverse()
      .map((p) => ({ ...photoOut(p), createdAt: p.createdAt, usedIn: usageOf(p.id) })),
  );
});

admin.post('/photos', requireSafeStorage('photo'), upload.array('files', 50), async (req, res) => {
  const created = [];
  const failed = [];
  for (const f of req.files || []) {
    try {
      const photo = await photoFromUpload(f);
      delete photo.name;
      db().photos.push(photo);
      created.push({ ...photoOut(photo), createdAt: photo.createdAt, usedIn: [] });
    } catch (err) {
      console.error('[upload]', f.originalname, err.message);
      failed.push(f.originalname);
    }
  }
  if (created.length) save();
  res.status(created.length ? 201 : 400).json({ created, failed, error: created.length ? undefined : 'No valid images were uploaded.' });
});

// Vercel: the browser uploads straight to Blob storage (function requests are
// capped at 4.5 MB), then registers the photo here.
// (Also on Vercel when R2/Cloudinary is the photo storage: Blob avoids that cap.)
admin.get('/upload-mode', (_req, res) => res.json({ mode: blobEnabled() && (photoStorage() === 'blob' || VERCEL) ? 'blob' : 'local' }));
admin.post('/blob', async (req, res, next) => {
  try {
    const { handleUpload } = await import('@vercel/blob/client');
    const out = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async () => ({ allowedContentTypes: Object.keys(ALLOWED), maximumSizeInBytes: 30 * 1024 * 1024, addRandomSuffix: true }),
    });
    res.json(out);
  } catch (err) {
    err.status = 400;
    err.expose = true;
    next(err);
  }
});
admin.post('/photos/register', (req, res) => {
  const { url, name } = req.body || {};
  const width = Math.round(Number(req.body?.width));
  const height = Math.round(Number(req.body?.height));
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch { /* invalid */ }
  if (!host.endsWith('.public.blob.vercel-storage.com') || !(width > 0 && height > 0)) return res.status(400).json({ error: 'Invalid upload.' });
  const photo = {
    id: newId(),
    url,
    file: null,
    blob: true,
    alt: str(String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' '), 200),
    width,
    height,
    ratio: +(width / height).toFixed(4),
    orientation: orientationOf(width / height),
    createdAt: new Date().toISOString(),
  };
  db().photos.push(photo);
  save();
  res.status(201).json({ ...photoOut(photo), createdAt: photo.createdAt, usedIn: [] });
});

admin.patch('/photos/:id', (req, res) => {
  const p = photoById(req.params.id);
  if (!p) return notFound(res);
  if (typeof req.body?.alt === 'string') p.alt = str(req.body.alt, 200);
  save();
  res.json(photoOut(p));
});

admin.delete('/photos/:id', (req, res) => {
  const d = db();
  const p = photoById(req.params.id);
  if (!p) return notFound(res);
  const id = p.id;
  d.photos = d.photos.filter((x) => x.id !== id);
  for (const key of Object.keys(d.sections)) d.sections[key] = d.sections[key].filter((x) => x.photoId !== id);
  for (const s of d.stories) {
    s.gallery = s.gallery.filter((x) => x.photoId !== id);
    if (s.coverId === id) s.coverId = null;
    if (s.bannerId === id) s.bannerId = null;
  }
  if (d.settings.logoId === id) d.settings.logoId = '';
  for (const post of d.posts) {
    if (post.coverId === id) post.coverId = null;
    post.blocks = post.blocks
      .filter((b) => !(b.type === 'image' && b.item.photoId === id))
      .map((b) => (b.type === 'gallery' ? { ...b, items: b.items.filter((x) => x.photoId !== id) } : b));
  }
  // Only delete files we own (uploads); never touch the repo's public/ images.
  removePhotoFile(p);
  save();
  res.json({ ok: true });
});

// --- sections
admin.get('/sections', (_req, res) => {
  const d = db();
  const out = {};
  for (const key of Object.keys(SECTIONS)) out[key] = d.sections[key] || [];
  res.json(out);
});
admin.put('/sections/:key', (req, res) => {
  const def = SECTIONS[req.params.key];
  if (!def) return notFound(res, 'Unknown section');
  db().sections[req.params.key] = cleanPlacements(req.body?.items, def.max);
  save();
  res.json(db().sections[req.params.key]);
});

// --- stories
function applyStory(s, b) {
  const d = db();
  s.couple = str(b.couple, 150) || 'Untitled story';
  s.title = str(b.title, 250);
  s.slug = uniqueSlug(str(b.slug, 100) || s.couple, d.stories, s.id);
  s.date = dateStr(b.date);
  s.location = str(b.location, 200);
  s.category = oneOf(b.category, STORY_CATEGORIES, 'Wedding');
  s.excerpt = str(b.excerpt, 600);
  s.body = text(b.body, 50000);
  s.coverId = photoById(b.coverId) ? b.coverId : null;
  s.bannerId = photoById(b.bannerId) ? b.bannerId : null;
  s.gallery = cleanPlacements(b.gallery, 500);
  s.published = bool(b.published);
  s.updatedAt = new Date().toISOString();
  return s;
}
admin.get('/stories', (_req, res) => res.json(db().stories.slice().sort((a, b) => byDateDesc(a.date, b.date)).map(storySummary)));
admin.get('/stories/:id', (req, res) => {
  const s = db().stories.find((x) => x.id === req.params.id);
  return s ? res.json(s) : notFound(res);
});
admin.post('/stories', (req, res) => {
  const s = applyStory({ id: newId(), createdAt: new Date().toISOString() }, req.body || {});
  db().stories.push(s);
  save();
  res.status(201).json(s);
});
admin.put('/stories/:id', (req, res) => {
  const s = db().stories.find((x) => x.id === req.params.id);
  if (!s) return notFound(res);
  applyStory(s, req.body || {});
  save();
  res.json(s);
});
admin.delete('/stories/:id', (req, res) => {
  const d = db();
  const before = d.stories.length;
  d.stories = d.stories.filter((x) => x.id !== req.params.id);
  if (d.stories.length === before) return notFound(res);
  save();
  res.json({ ok: true });
});

// --- Instagram → stories
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
admin.get('/instagram', (_req, res) => res.json(instagramStatus()));
admin.put('/instagram', wrap(async (req, res) => {
  const b = req.body || {};
  const token = str(b.token, 2000).replace(/\s+/g, '');
  if (token) await connectInstagram(token);
  await updateInstagramOptions(b);
  if (token && b.onlyNew === true) await markExistingAsSeen();
  res.json(instagramStatus());
}));
admin.post('/instagram/sync', wrap(async (_req, res) => {
  const out = await syncInstagram();
  res.json({ ...out, status: instagramStatus() });
}));
// Download broken imported photos again (fresh links from Instagram).
admin.post('/instagram/repair', wrap(async (_req, res) => {
  const out = await repairInstagramImages();
  res.json({ ...out, status: instagramStatus() });
}));
// Re-read like / comment counts of imported posts.
admin.post('/instagram/likes', wrap(async (_req, res) => {
  const out = await refreshInstagramStats();
  res.json({ ...out, status: instagramStatus() });
}));
// Replace the homepage picks and portfolio with random Instagram photos.
admin.post('/instagram/fill', wrap(async (_req, res) => {
  const out = await fillFromInstagram();
  res.json({ ...out, status: instagramStatus() });
}));
admin.delete('/instagram', wrap(async (_req, res) => {
  await disconnectInstagram();
  res.json(instagramStatus());
}));

// --- posts
function applyPost(p, b) {
  const d = db();
  p.title = str(b.title, 250) || 'Untitled post';
  p.slug = uniqueSlug(str(b.slug, 100) || p.title, d.posts, p.id);
  p.excerpt = str(b.excerpt, 600);
  p.coverId = photoById(b.coverId) ? b.coverId : null;
  p.tags = (Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(','))
    .map((t) => str(t, 40))
    .filter(Boolean)
    .slice(0, 12);
  p.blocks = cleanBlocks(b.blocks);
  const publish = bool(b.published);
  if (publish && !p.published) p.publishedAt = new Date().toISOString();
  if (b.publishedAt && dateStr(String(b.publishedAt).slice(0, 10))) p.publishedAt = new Date(b.publishedAt).toISOString();
  p.published = publish;
  p.updatedAt = new Date().toISOString();
  return p;
}
admin.get('/posts', (_req, res) =>
  res.json(db().posts.slice().sort((a, b) => byDateDesc(a.publishedAt || a.createdAt, b.publishedAt || b.createdAt)).map(postSummary)),
);
admin.get('/posts/:id', (req, res) => {
  const p = db().posts.find((x) => x.id === req.params.id);
  return p ? res.json(p) : notFound(res);
});
admin.post('/posts', (req, res) => {
  const p = applyPost({ id: newId(), createdAt: new Date().toISOString(), published: false, publishedAt: null }, req.body || {});
  db().posts.push(p);
  save();
  res.status(201).json(p);
});
admin.put('/posts/:id', (req, res) => {
  const p = db().posts.find((x) => x.id === req.params.id);
  if (!p) return notFound(res);
  applyPost(p, req.body || {});
  save();
  res.json(p);
});
admin.delete('/posts/:id', (req, res) => {
  const d = db();
  const before = d.posts.length;
  d.posts = d.posts.filter((x) => x.id !== req.params.id);
  if (d.posts.length === before) return notFound(res);
  save();
  res.json({ ok: true });
});

// --- videos (YouTube)
function youtubeId(input) {
  const v = String(input || '').trim();
  const m = v.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/);
  if (m) return m[1];
  return /^[\w-]{11}$/.test(v) ? v : null;
}

// Look up a video's title on YouTube (public oEmbed endpoint, no API key).
async function youtubeTitle(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return '';
    return str((await r.json()).title, 200);
  } catch {
    return '';
  }
}

admin.get('/videos', (_req, res) => res.json(db().videos));
admin.put('/videos', async (req, res) => {
  const input = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
  const out = [];
  const bad = [];
  for (const v of input) {
    const id = youtubeId(v?.youtubeId ?? v?.url);
    if (!id) {
      bad.push(str(v?.youtubeId ?? v?.url, 100));
      continue;
    }
    const prev = db().videos.find((x) => x.id === v.id);
    out.push({
      id: prev ? prev.id : newId(),
      youtubeId: id,
      title: str(v.title, 200) || (prev?.youtubeId === id && prev.title) || (await youtubeTitle(id)),
      description: str(v.description, 1000),
      group: str(v.group, 80),
      featured: bool(v.featured),
      hero: bool(v.hero),
      uploadDate: dateStr(v.uploadDate),
      createdAt: prev?.createdAt || new Date().toISOString(),
    });
  }
  if (bad.length) return res.status(400).json({ error: `Not a YouTube link: ${bad.join(', ')}` });
  // Only one featured film and one hero background.
  for (const flag of ['featured', 'hero']) {
    let seen = false;
    for (const v of out) {
      if (v[flag] && seen) v[flag] = false;
      if (v[flag]) seen = true;
    }
  }
  db().videos = out;
  save();
  res.json(out);
});

// --- studio ERP (bookings, deliverables, tasks, quotes, finance, calendar)
admin.use('/erp', erpRouter());
admin.use(teamRouter());
admin.use(adminExtras({ originFor }));
storageRoutes(admin);

// --- enquiries
admin.get('/enquiries', (_req, res) => {
  const d = db();
  res.json(d.enquiries.map((e) => ({ ...e, channel: channelOf(e), bookingId: d.bookings.find((b) => b.enquiryId === e.id)?.id || null, packageName: d.packages.find((p) => p.id === e.packageId)?.name || '' })));
});
admin.patch('/enquiries/:id', (req, res) => {
  const e = db().enquiries.find((x) => x.id === req.params.id);
  if (!e) return notFound(res);
  e.read = bool(req.body?.read);
  save();
  res.json(e);
});
admin.delete('/enquiries/:id', (req, res) => {
  const d = db();
  d.enquiries = d.enquiries.filter((x) => x.id !== req.params.id);
  save();
  res.json({ ok: true });
});

api.use('/admin', admin);
api.use((_req, res) => notFound(res));
app.use('/api', api);

/* ----------------------------- static files ----------------------------- */

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));

app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(sitemap(originFor(req))));
app.get('/robots.txt', (req, res) => res.type('text/plain').send(robots(originFor(req))));
// Used by the Vite dev server so development pages get the same SEO tags.
app.get('/__seo', (req, res) => res.json(renderSeo(String(req.query.path || '/'), originFor(req))));

const DIST = path.join(ROOT, 'dist');
// On Vercel the build renames index.html to _shell.html so every page goes
// through here and gets its SEO tags; the CDN serves everything else.
const SHELL = [path.join(DIST, '_shell.html'), path.join(DIST, 'index.html')].find((f) => fs.existsSync(f));
if ((PROD || VERCEL) && SHELL) {
  const indexHtml = fs.readFileSync(SHELL, 'utf8');
  app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }));
  // Photos in public/ (stories, seed images) rarely change: cache for a week.
  for (const dir of ['Stories', 'seed']) app.use(`/${dir}`, express.static(path.join(DIST, dir), { index: false, maxAge: '7d' }));
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/(api|uploads)\/).*/, (req, res) => {
    const seo = renderSeo(req.path, originFor(req));
    res.status(seo.status).type('html').set('Cache-Control', 'no-cache').send(applySeo(indexHtml, seo));
  });
}

// Errors (including multer's "file too large")
app.use((err, _req, res, _next) => {
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status === 413 ? 'That file is too large (max 30 MB).' : err.expose ? err.message : 'Server error' });
});

startInstagramSync(ready);
startDailyJobs(ready);
if (!VERCEL) app.listen(PORT, () => console.log(`[server] http://localhost:${PORT}${PROD ? '' : '  (API for the Vite dev server)'}`));

export default app;
