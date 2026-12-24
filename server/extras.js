// Client galleries (admin side), reviews, packages, location pages, the admin
// inbox (notifications) and reminders.
import express from 'express';
import { db, save, newId, slugify } from './db.js';
import { str, text, num, bool, dateStr, money } from './util.js';
import { galleryUpload, galleryPhotoFromUpload, removePhotoFile, photoOut, openOriginal, originalInfo, attachment, mapLimit, IMAGE_CONCURRENCY, previewsFor, canHavePreviews, localOriginalPath, galleryStorage, galleryAdminPhoto, needsWebpCopy, webpCopyOf } from './media.js';
import { directRoutes } from './direct.js';
import { S3, s3DownloadUrl } from './s3.js';
import { writeZip } from './zip.js';
import { hashPassword } from './auth.js';
import { token } from './erp.js';
import { reminders, dismiss } from './reminders.js';
import { emailEnabled, notifyAddress } from './notify.js';
import { razorpayEnabled } from './client.js';
import { cloudinaryEnabled } from './cloudinary.js';
import { STORAGE } from './db.js';
import { requireSafeStorage, photoStorage } from './storage.js';

const byDateDesc = (a, b) => String(b).localeCompare(String(a));
const ORIGINALS_PART = 100;

/* ----------------------------- locations ----------------------------- */

// "Kochi, Kerala" -> "Kochi"
export const placeOf = (location) => String(location || '').split(/[,|/–—]/)[0].replace(/\s+/g, ' ').trim();

export function allLocations() {
  const d = db();
  const map = new Map();
  for (const s of d.stories.filter((x) => x.published)) {
    const name = placeOf(s.location);
    if (!name) continue;
    const slug = slugify(name);
    if (!map.has(slug)) map.set(slug, { slug, name, stories: [] });
    map.get(slug).stories.push(s);
  }
  for (const l of d.locations) {
    const cur = map.get(l.slug) || { slug: l.slug, name: l.name, stories: [] };
    map.set(l.slug, { ...cur, name: l.name || cur.name, intro: l.intro || '', hidden: Boolean(l.hidden), custom: Boolean(l.custom) });
  }
  return [...map.values()].map((l) => ({ intro: '', hidden: false, custom: false, ...l, stories: l.stories.sort((a, b) => byDateDesc(a.date, b.date)) }));
}
export const publicLocations = () => allLocations().filter((l) => !l.hidden && (l.stories.length || l.custom)).sort((a, b) => b.stories.length - a.stories.length || a.name.localeCompare(b.name));

/* ----------------------------- packages & reviews ----------------------------- */

const cleanItems = (v) => (Array.isArray(v) ? v.slice(0, 50) : []).map((i) => ({ id: str(i?.id, 64) || newId(), description: str(i?.description, 500), qty: num(i?.qty, 0, 1e6, 1), rate: money(i?.rate) })).filter((i) => i.description);
export const packageTotal = (p) => p.items.reduce((s, i) => s + i.qty * i.rate, 0);

function cleanPackage(b, prev = {}) {
  return {
    ...prev,
    name: str(b.name, 120) || 'Package',
    tagline: str(b.tagline, 200),
    priceLabel: str(b.priceLabel, 80),
    description: text(b.description, 3000),
    highlights: (Array.isArray(b.highlights) ? b.highlights : String(b.highlights || '').split('\n')).map((h) => str(h, 200)).filter(Boolean).slice(0, 20),
    items: cleanItems(b.items),
    coverId: db().photos.some((p) => p.id === b.coverId) ? b.coverId : null,
    featured: bool(b.featured),
    published: bool(b.published),
    order: num(b.order, -1e6, 1e6, prev.order ?? Date.now()),
    updatedAt: new Date().toISOString(),
  };
}
export const packageOut = (p) => ({ ...p, total: packageTotal(p), cover: photoOut(db().photos.find((x) => x.id === p.coverId)) });

function cleanReview(b, prev = {}) {
  return {
    ...prev,
    name: str(b.name, 120) || 'Anonymous',
    event: str(b.event, 150),
    location: str(b.location, 150),
    rating: Math.round(num(b.rating, 1, 5, 5)),
    text: text(b.text, 3000).trim(),
    date: dateStr(b.date) || prev.date || new Date().toISOString().slice(0, 10),
    photoId: db().photos.some((p) => p.id === b.photoId) ? b.photoId : null,
    approved: bool(b.approved),
    featured: bool(b.featured),
    updatedAt: new Date().toISOString(),
  };
}
export const reviewOut = (r) => ({ id: r.id, name: r.name, event: r.event, location: r.location, rating: r.rating, text: r.text, date: r.date, featured: r.featured, photo: photoOut(db().photos.find((p) => p.id === r.photoId)) });
export const publicReviews = () => db().reviews.filter((r) => r.approved).sort((a, b) => Number(b.featured) - Number(a.featured) || byDateDesc(a.date, b.date)).map(reviewOut);

/* ----------------------------- public API ----------------------------- */

export function publicExtras(storySummary) {
  const r = express.Router();
  r.get('/reviews', (_req, res) => res.json(publicReviews()));
  r.get('/packages', (_req, res) => res.json(db().packages.filter((p) => p.published).sort((a, b) => a.order - b.order).map(packageOut)));
  r.get('/locations', (_req, res) => res.json(publicLocations().map((l) => ({ slug: l.slug, name: l.name, count: l.stories.length }))));
  r.get('/locations/:slug', (req, res) => {
    const l = publicLocations().find((x) => x.slug === req.params.slug);
    if (!l) return res.status(404).json({ error: 'Not found' });
    const names = new Set([l.name.toLowerCase()]);
    const reviews = publicReviews().filter((rv) => names.has(placeOf(rv.location).toLowerCase()));
    res.json({ slug: l.slug, name: l.name, intro: l.intro, stories: l.stories.map(storySummary), reviews, others: publicLocations().filter((x) => x.slug !== l.slug).slice(0, 12).map((x) => ({ slug: x.slug, name: x.name })) });
  });
  return r;
}

/* ----------------------------- admin API ----------------------------- */

export function adminExtras({ originFor }) {
  const r = express.Router();
  const d = () => db();

  // --- galleries
  const galleryOut = (g) => {
    const photos = d().photos;
    const b = d().bookings.find((x) => x.id === g.bookingId);
    return {
      id: g.id, title: g.title, token: g.token, bookingId: g.bookingId, booking: b ? { title: b.title, code: b.code, client: b.client } : null,
      hasPassword: Boolean(g.passwordHash), allowDownload: g.allowDownload, published: g.published, expiresAt: g.expiresAt || '', message: g.message || '',
      coverId: g.coverId, photoCount: g.photoIds.length, favourites: g.favourites || [], favouritesLimit: g.favouritesLimit || 0,
      favouritesSubmittedAt: g.favouritesSubmittedAt || '', favouritesNote: g.favouritesNote || '', views: g.views || 0, createdAt: g.createdAt,
      favouriteParts: Math.ceil((g.favourites || []).length / ORIGINALS_PART), originalParts: Math.ceil(g.photoIds.length / ORIGINALS_PART),
      cover: photoOut(photos.find((p) => p.id === (g.coverId || g.photoIds[0]))),
    };
  };
  const gallery = (id) => d().galleries.find((g) => g.id === id);
  r.get('/galleries', (_req, res) => res.json(d().galleries.slice().sort((a, b) => byDateDesc(a.createdAt, b.createdAt)).map(galleryOut)));
  r.post('/galleries', (req, res) => {
    const b = req.body || {};
    const booking = d().bookings.find((x) => x.id === b.bookingId);
    const g = {
      id: newId(), token: token(), title: str(b.title, 150) || (booking ? booking.title : 'Gallery'), bookingId: booking?.id || null,
      passwordHash: '', keyVersion: 0, allowDownload: true, published: false, expiresAt: '', message: '', coverId: null, photoIds: [], favourites: [], favouritesLimit: 0,
      createdAt: new Date().toISOString(),
    };
    d().galleries.push(g);
    save();
    res.status(201).json(galleryOut(g));
  });
  r.get('/galleries/:id', (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const byId = new Map(d().photos.map((p) => [p.id, p]));
    res.json({ ...galleryOut(g), photos: g.photoIds.map((id) => byId.get(id)).filter(Boolean).map(galleryAdminPhoto) });
  });
  r.put('/galleries/:id', (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const b = req.body || {};
    if (typeof b.title === 'string') g.title = str(b.title, 150) || g.title;
    if ('bookingId' in b) g.bookingId = d().bookings.some((x) => x.id === b.bookingId) ? b.bookingId : null;
    if (typeof b.allowDownload === 'boolean') g.allowDownload = b.allowDownload;
    if (typeof b.published === 'boolean') g.published = b.published;
    if ('expiresAt' in b) g.expiresAt = dateStr(b.expiresAt);
    if (typeof b.message === 'string') g.message = text(b.message, 2000);
    if ('favouritesLimit' in b) g.favouritesLimit = Math.round(num(b.favouritesLimit, 0, 5000, 0));
    if ('coverId' in b) g.coverId = g.photoIds.includes(b.coverId) ? b.coverId : null;
    if (Array.isArray(b.photoIds)) {
      const own = new Set(g.photoIds);
      const order = b.photoIds.filter((id) => own.has(id));
      g.photoIds = [...new Set([...order, ...g.photoIds])];
    }
    if (b.password === null || b.password === '') {
      if (b.password === null && g.passwordHash) {
        g.passwordHash = '';
        g.keyVersion = (g.keyVersion || 0) + 1;
      }
    } else if (typeof b.password === 'string') {
      if (b.password.length < 4) return res.status(400).json({ error: 'Password: at least 4 characters.' });
      g.passwordHash = hashPassword(b.password);
      g.keyVersion = (g.keyVersion || 0) + 1;
    }
    if (b.newLink === true) g.token = token();
    if (b.clearFavourites === true) {
      g.favourites = [];
      g.favouritesSubmittedAt = '';
      g.favouritesNote = '';
    }
    save();
    res.json(galleryOut(g));
  });
  r.delete('/galleries/:id', (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const ids = new Set(g.photoIds);
    for (const p of d().photos.filter((x) => ids.has(x.id) && x.galleryId === g.id)) removePhotoFile(p);
    d().photos = d().photos.filter((x) => !(ids.has(x.id) && x.galleryId === g.id));
    d().galleries = d().galleries.filter((x) => x.id !== g.id);
    save();
    res.json({ ok: true });
  });
  r.post('/galleries/:id/photos', requireSafeStorage('gallery'), galleryUpload.array('files', 20), async (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const created = [];
    const failed = [];
    // Files are encoded in parallel (bounded); photos are added in the order they were sent.
    const results = await mapLimit(req.files || [], IMAGE_CONCURRENCY, async (f) => {
      try {
        return await galleryPhotoFromUpload(f, { galleryId: g.id });
      } catch (err) {
        console.error('[gallery upload]', f.originalname, err.message);
        return null;
      } finally {
        f.buffer = null; // let the upload's memory go as soon as it is processed
      }
    });
    // The gallery may have been deleted while the files were being processed.
    const live = gallery(g.id);
    if (!live) {
      results.forEach((p) => p && removePhotoFile(p));
      return res.status(404).json({ error: 'Not found' });
    }
    results.forEach((p, i) => {
      if (!p) return failed.push(req.files[i].originalname);
      d().photos.push(p);
      live.photoIds.push(p.id);
      created.push(galleryAdminPhoto(p));
    });
    if (created.length) save();
    res.status(created.length ? 201 : 400).json({ created, failed, error: created.length ? undefined : 'No valid images were uploaded.' });
  });
  // Direct uploads: the browser sends files straight to storage (see direct.js).
  directRoutes(r, gallery);
  // Backfill preview sizes for photos uploaded before they existed. Idempotent;
  // stops after ~20 s (serverless time limits) and reports what is left.
  r.post('/galleries/:id/previews', async (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const byId = new Map(d().photos.map((p) => [p.id, p]));
    const todo = g.photoIds.map((id) => byId.get(id)).filter((p) => p && !Array.isArray(p.variants) && canHavePreviews(p));
    const until = Date.now() + 20000;
    let updated = 0;
    let failed = 0;
    await mapLimit(todo, IMAGE_CONCURRENCY, async (p) => {
      if (Date.now() > until) return;
      try {
        const variants = await previewsFor(p);
        const live = d().photos.find((x) => x.id === p.id);
        if (!live || Array.isArray(live.variants)) return removePhotoFile({ variants });
        live.variants = variants;
        updated++;
        save();
      } catch (err) {
        failed++;
        console.error('[gallery previews]', p.id, err.message);
      }
    });
    const remaining = (gallery(g.id)?.photoIds || []).map((id) => d().photos.find((p) => p.id === id)).filter((p) => p && !Array.isArray(p.variants) && canHavePreviews(p)).length;
    res.json({ updated, failed, remaining });
  });
  // Older photos (no private original): make their client WebP and keep the old
  // file as the private original. Idempotent; stops after ~20 s and reports what is left.
  r.post('/galleries/:id/webp-copies', async (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const pending = () => (gallery(g.id)?.photoIds || []).map((id) => d().photos.find((p) => p.id === id)).filter((p) => p && needsWebpCopy(p));
    const until = Date.now() + 20000;
    let updated = 0;
    let failed = 0;
    await mapLimit(pending(), IMAGE_CONCURRENCY, async (p) => {
      if (Date.now() > until) return;
      try {
        const { fields, old, created } = await webpCopyOf(p);
        const live = d().photos.find((x) => x.id === p.id);
        // Deleted or converted meanwhile: drop what was just made.
        if (!live || !needsWebpCopy(live) || live.url !== old.url) return removePhotoFile(created);
        Object.assign(live, fields);
        for (const k of Object.keys(fields)) if (live[k] === undefined) delete live[k];
        updated++;
        save();
        removePhotoFile(old);
      } catch (err) {
        failed++;
        console.error('[gallery webp copies]', p.id, err.message);
      }
    });
    res.json({ updated, failed, remaining: pending().length });
  });
  r.delete('/galleries/:id/photos/:photoId', (req, res) => {
    const g = gallery(req.params.id);
    const p = g && d().photos.find((x) => x.id === req.params.photoId && x.galleryId === g.id);
    if (!p) return res.status(404).json({ error: 'Not found' });
    removePhotoFile(p);
    d().photos = d().photos.filter((x) => x.id !== p.id);
    g.photoIds = g.photoIds.filter((x) => x !== p.id);
    g.favourites = (g.favourites || []).filter((x) => x !== p.id);
    if (g.coverId === p.id) g.coverId = null;
    save();
    res.json({ ok: true });
  });
  // The photographer's original files (as uploaded, not the clients' WebP).
  r.get('/galleries/:id/photos/:photoId/original', async (req, res, next) => {
    try {
      const g = gallery(req.params.id);
      const p = g && g.photoIds.includes(req.params.photoId) && d().photos.find((x) => x.id === req.params.photoId);
      if (!p) return res.status(404).json({ error: 'Not found' });
      const info = originalInfo(p, `${g.title.replace(/[^\w -]+/g, '').trim() || 'gallery'}-${p.id.slice(0, 6)}`);
      res.set({ 'Content-Type': info.mime, 'Content-Disposition': attachment(info.name), 'Cache-Control': 'private, no-store' });
      // S3 / R2: the browser downloads straight from storage (short-lived signed link).
      if (p.original?.s3Key) {
        res.removeHeader('Content-Disposition');
        res.removeHeader('Content-Type');
        return res.redirect(302, s3DownloadUrl(p.original.s3Bucket || S3.privateBucket, p.original.s3Key, attachment(info.name)));
      }
      // Local files: sendFile gives Content-Length, Range (resumable downloads) and ETag.
      const local = localOriginalPath(p);
      if (local) return res.sendFile(local, { cacheControl: false, dotfiles: 'allow' }, (err) => err && !res.headersSent && next(err));
      const stream = await openOriginal(p);
      const size = stream.size || p.original?.size;
      if (size) res.set('Content-Length', String(size));
      stream.on('error', (err) => {
        console.error('[original download]', err.message);
        if (res.headersSent) res.destroy();
        else next(err);
      });
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  });
  r.get('/galleries/:id/originals.zip', async (req, res, next) => {
    try {
      const g = gallery(req.params.id);
      if (!g) return res.status(404).json({ error: 'Not found' });
      const byId = new Map(d().photos.map((p) => [p.id, p]));
      const favs = req.query.only === 'favourites';
      const photos = (favs ? (g.favourites || []).filter((id) => g.photoIds.includes(id)) : g.photoIds).map((id) => byId.get(id)).filter(Boolean);
      if (!photos.length) return res.status(404).json({ error: favs ? 'The client has not picked any favourites yet.' : 'This gallery has no photos.' });
      const parts = Math.max(1, Math.ceil(photos.length / ORIGINALS_PART));
      const part = Math.min(parts, Math.max(1, Math.round(num(req.query.part, 1, 1000, 1))));
      const slice = photos.slice((part - 1) * ORIGINALS_PART, part * ORIGINALS_PART);
      const base = g.title.replace(/[^\w -]+/g, '').trim() || 'gallery';
      res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': attachment(`${base} - ${favs ? 'favourites ' : ''}originals${parts > 1 ? ` - part ${part} of ${parts}` : ''}.zip`) });
      await writeZip(
        res,
        slice.map((p, i) => ({ name: originalInfo(p, `${base} ${String((part - 1) * ORIGINALS_PART + i + 1).padStart(4, '0')}`).name, open: () => openOriginal(p) })), // writeZip de-duplicates names
      );
    } catch (err) {
      if (res.headersSent) {
        console.error('[originals zip]', err.message);
        res.destroy();
      } else next(err);
    }
  });
  r.get('/galleries/:id/favourites.txt', (req, res) => {
    const g = gallery(req.params.id);
    if (!g) return res.status(404).json({ error: 'Not found' });
    const byId = new Map(d().photos.map((p) => [p.id, p]));
    const lines = (g.favourites || []).map((id) => byId.get(id)).filter(Boolean).map((p) => p.name || p.url.split('/').pop());
    res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${g.title.replace(/[^\w -]+/g, '')} - selection.txt"` });
    res.send(lines.join('\r\n') + '\r\n');
  });

  // --- reviews
  r.get('/reviews', (_req, res) => {
    const bookings = new Map(d().bookings.map((b) => [b.id, b]));
    res.json(d().reviews.slice().sort((a, b) => Number(a.approved) - Number(b.approved) || byDateDesc(a.createdAt, b.createdAt)).map((rv) => ({ ...rv, booking: bookings.get(rv.bookingId)?.title || '', photo: photoOut(d().photos.find((p) => p.id === rv.photoId)) })));
  });
  r.post('/reviews', (req, res) => {
    const rv = { id: newId(), source: 'studio', bookingId: null, createdAt: new Date().toISOString(), ...cleanReview(req.body || {}) };
    if (!rv.text) return res.status(400).json({ error: 'Add the review text.' });
    d().reviews.unshift(rv);
    save();
    res.status(201).json(rv);
  });
  r.put('/reviews/:id', (req, res) => {
    const rv = d().reviews.find((x) => x.id === req.params.id);
    if (!rv) return res.status(404).json({ error: 'Not found' });
    Object.assign(rv, cleanReview(req.body || {}, rv));
    save();
    res.json(rv);
  });
  r.delete('/reviews/:id', (req, res) => {
    d().reviews = d().reviews.filter((x) => x.id !== req.params.id);
    save();
    res.json({ ok: true });
  });

  // --- packages
  r.get('/packages', (_req, res) => res.json(d().packages.slice().sort((a, b) => a.order - b.order).map(packageOut)));
  r.post('/packages', (req, res) => {
    const p = { id: newId(), createdAt: new Date().toISOString(), ...cleanPackage(req.body || {}) };
    d().packages.push(p);
    save();
    res.status(201).json(packageOut(p));
  });
  r.put('/packages/:id', (req, res) => {
    const p = d().packages.find((x) => x.id === req.params.id);
    if (!p) return res.status(404).json({ error: 'Not found' });
    Object.assign(p, cleanPackage(req.body || {}, p));
    save();
    res.json(packageOut(p));
  });
  r.delete('/packages/:id', (req, res) => {
    d().packages = d().packages.filter((x) => x.id !== req.params.id);
    save();
    res.json({ ok: true });
  });

  // --- locations
  r.get('/locations', (_req, res) => res.json(allLocations().map((l) => ({ slug: l.slug, name: l.name, intro: l.intro, hidden: l.hidden, custom: l.custom, stories: l.stories.length }))));
  r.put('/locations/:slug', (req, res) => {
    const b = req.body || {};
    let l = d().locations.find((x) => x.slug === req.params.slug);
    if (!l) {
      if (!allLocations().some((x) => x.slug === req.params.slug)) return res.status(404).json({ error: 'Not found' });
      l = { slug: req.params.slug, custom: false };
      d().locations.push(l);
    }
    if (typeof b.name === 'string' && b.name.trim()) l.name = str(b.name, 100);
    if (typeof b.intro === 'string') l.intro = text(b.intro, 5000);
    if (typeof b.hidden === 'boolean') l.hidden = b.hidden;
    save();
    res.json(l);
  });
  r.post('/locations', (req, res) => {
    const name = str(req.body?.name, 100);
    if (!name) return res.status(400).json({ error: 'Add a place name.' });
    const slug = slugify(name);
    if (allLocations().some((x) => x.slug === slug)) return res.status(400).json({ error: 'That place is already listed.' });
    const l = { slug, name, intro: text(req.body?.intro, 5000), hidden: false, custom: true };
    d().locations.push(l);
    save();
    res.status(201).json(l);
  });
  r.delete('/locations/:slug', (req, res) => {
    d().locations = d().locations.filter((x) => x.slug !== req.params.slug);
    save();
    res.json({ ok: true });
  });

  // --- inbox & reminders
  r.get('/notifications', (_req, res) => res.json(d().notifications || []));
  r.post('/notifications/read', (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? new Set(req.body.ids) : null;
    for (const n of d().notifications || []) if (!ids || ids.has(n.id)) n.read = true;
    save();
    res.json({ ok: true });
  });
  r.get('/reminders', (req, res) => res.json(reminders(originFor(req))));
  r.post('/reminders/dismiss', (req, res) => {
    const id = str(req.body?.id, 300);
    if (!id) return res.status(400).json({ error: 'Missing id' });
    dismiss(id);
    res.json({ ok: true });
  });
  // Which optional services are set up (shown in Settings).
  r.get('/integrations', (_req, res) => {
    const to = notifyAddress();
    res.json({
      email: emailEnabled ? { to: to.replace(/^(.).*(@.*)$/, '$1…$2') } : null,
      razorpay: razorpayEnabled,
      cloudinary: cloudinaryEnabled,
      photoStorage: photoStorage(),
      galleryStorage: galleryStorage(),
      database: STORAGE,
      instagram: Boolean(d().meta?.instagram?.token || process.env.INSTAGRAM_ACCESS_TOKEN),
    });
  });

  // Badge counts for the sidebar.
  r.get('/counts', (req, res) => {
    const role = req.user?.role;
    res.json({
      unreadNotifications: (d().notifications || []).filter((n) => !n.read).length,
      reminders: role === 'team' ? 0 : reminders(originFor(req)).length,
      unreadEnquiries: d().enquiries.filter((e) => !e.read).length,
      pendingReviews: d().reviews.filter((x) => !x.approved).length,
      pendingClaims: role === 'owner' ? d().claims.filter((c) => c.status === 'pending').length : 0,
    });
  });

  return r;
}
