// Public pages for clients, reached by unguessable links the studio shares:
//   /q/<token>        a quotation the couple can accept online
//   /client/<token>   their booking: payments, documents, galleries, review
//   /gallery/<token>  a private photo gallery (optional password)
// plus the date-availability check used by the enquiry form.
import express from 'express';
import crypto from 'node:crypto';
import { db, save, newId } from './db.js';
import { DEFAULT_SETTINGS } from './seed.js';
import { str, text, num, dateStr, money } from './util.js';
import { ERP } from '../src/shared/erp.js';
import { clientQuote } from '../src/shared/quote.js';
import { convertQuote, recordPayment, bookingTotals, invoiceFor, sendQuote, sendInvoice, sendReceipt, token } from './erp.js';
import { notify } from './notify.js';
import { photoOut, openPhoto, clientFileInfo, attachment, localPhotoPath } from './media.js';
import { writeZip } from './zip.js';
import { S3, s3DownloadUrl } from './s3.js';
import { signKey, verifyKey, verifyPassword } from './auth.js';

const settings = () => ({ ...DEFAULT_SETTINGS, ...db().settings });
const today = () => new Date().toISOString().slice(0, 10);
const label = (list, id) => ERP[list].find((s) => s.id === id)?.label || id;
const notFound = (res) => res.status(404).json({ error: 'This link is not valid any more. Please ask the studio for a new one.' });

// Simple per-IP limiter for the few write actions clients can take.
function limiter(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const list = (hits.get(req.ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Too many tries. Please wait a few minutes.' });
    list.push(now);
    hits.set(req.ip, list);
    if (hits.size > 5000) hits.clear();
    next();
  };
}
const slow = limiter(20, 15 * 60 * 1000);

function business() {
  const s = settings();
  return {
    name: s.siteName, legalName: s.legalName, logoUrl: db().photos.find((p) => p.id === s.logoId)?.url || '',
    phone: s.phone, whatsapp: s.whatsapp, email: s.email, address: s.businessAddress, gstin: s.gstin, currency: s.currency || 'INR',
  };
}

/* ----------------------------- payments config ----------------------------- */

const RZP_KEY = process.env.RAZORPAY_KEY_ID || '';
const RZP_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const RZP_API = (process.env.RAZORPAY_API_URL || 'https://api.razorpay.com').replace(/\/+$/, '');
export const razorpayEnabled = Boolean(RZP_KEY && RZP_SECRET);

function payOptions(b) {
  const s = settings();
  const { paid, balance } = bookingTotals(b);
  const advance = paid === 0 ? Math.min(balance, Math.round((b.amount * (Number(s.advancePercent) || 0)) / 100)) : 0;
  return {
    upi: s.upiId ? { id: s.upiId, name: s.upiName || s.legalName || s.siteName } : null,
    razorpay: razorpayEnabled,
    bankDetails: s.bankDetails,
    suggested: advance > 0 ? { label: `Advance (${s.advancePercent}%)`, amount: advance } : balance > 0 ? { label: 'Balance', amount: balance } : null,
    balance,
  };
}

const upiLink = (s, amount, note) => {
  const p = new URLSearchParams({ pa: s.upiId, pn: s.upiName || s.legalName || s.siteName, cu: s.currency || 'INR', tn: note.slice(0, 50) });
  if (amount > 0) p.set('am', amount.toFixed(2));
  return `upi://pay?${p.toString()}`;
};

/* ----------------------------- views ----------------------------- */

function quoteView(q) {
  const expired = q.status === 'sent' && q.validUntil && q.validUntil < today();
  const b = q.bookingId && db().bookings.find((x) => x.id === q.bookingId);
  return {
    number: q.number, title: q.title, client: { name: q.client.name }, issueDate: q.issueDate, validUntil: q.validUntil, eventDate: q.eventDate,
    ...clientQuote(q), taxRate: q.taxRate,
    notes: q.notes, terms: q.terms, status: q.status, expired, acceptedAt: q.acceptedAt || '', acceptedBy: q.acceptedBy || '',
    canAccept: (q.status === 'sent' || q.status === 'draft') && !expired,
    portalToken: b?.portalToken || '',
    business: business(),
  };
}

function portalView(b) {
  const d = db();
  const { paid, balance } = bookingTotals(b);
  const inv = invoiceFor(b);
  const q = b.quoteId && d.quotes.find((x) => x.id === b.quoteId);
  const review = d.reviews.find((r) => r.bookingId === b.id);
  return {
    code: b.code, title: b.title, status: b.status, statusLabel: label('bookingStatuses', b.status), client: { name: b.client.name },
    packageName: b.packageName,
    events: b.events.filter((e) => e.date).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)).map((e) => ({ id: e.id, name: e.name, date: e.date, time: e.time, venue: e.venue })),
    deliverables: b.deliverables.map((x) => ({ id: x.id, title: x.title, dueDate: x.dueDate, status: x.status, statusLabel: label('deliverableStatuses', x.status), deliveredAt: x.deliveredAt })),
    amount: b.amount, paid, balance,
    payments: inv.payments,
    invoiceNumber: inv.number,
    quote: q ? { number: q.number } : null,
    claims: d.claims.filter((c) => c.bookingId === b.id && c.status === 'pending').map((c) => ({ id: c.id, amount: c.amount, date: c.date, reference: c.reference })),
    galleries: d.galleries
      .filter((g) => g.bookingId === b.id && g.published)
      .map((g) => ({ token: g.token, title: g.title, count: g.photoIds.length, cover: photoOut(d.photos.find((p) => p.id === (g.coverId || g.photoIds[0]))), locked: Boolean(g.passwordHash) })),
    review: review ? { rating: review.rating, text: review.text, name: review.name, approved: review.approved } : null,
    pay: payOptions(b),
    business: business(),
  };
}

/* ----------------------------- router ----------------------------- */

export function clientRouter() {
  const r = express.Router();
  const quoteBy = (t) => t && db().quotes.find((q) => q.shareToken === t);
  const bookingBy = (t) => t && db().bookings.find((b) => b.portalToken === t);
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex');
    next();
  };
  r.use(noStore);

  // --- availability (enquiry form)
  r.get('/availability', limiter(60, 10 * 60 * 1000), (req, res) => {
    const date = dateStr(req.query.date);
    if (!date) return res.status(400).json({ error: 'Pick a date.' });
    if (date < today()) return res.json({ date, status: 'past' });
    const max = Math.max(1, Number(settings().maxShootsPerDay) || 1);
    const count = db().bookings.filter((b) => !['cancelled', 'enquiry'].includes(b.status) && b.events.some((e) => e.date === date)).length;
    res.json({ date, status: count >= max ? 'booked' : max > 1 && count === max - 1 ? 'limited' : 'available' });
  });

  // --- quotation
  r.get('/quote/:token', (req, res) => {
    const q = quoteBy(req.params.token);
    if (!q) return notFound(res);
    if (!q.viewedAt) {
      q.viewedAt = new Date().toISOString();
      notify('quote', `${q.client.name || 'A client'} opened quotation ${q.number}`, '', `quotes/${q.id}`);
    }
    res.json(quoteView(q));
  });
  r.get('/quote/:token/pdf', async (req, res, next) => {
    const q = quoteBy(req.params.token);
    if (!q) return notFound(res);
    sendQuote(res, q, req.query.inline).catch(next);
  });
  r.post('/quote/:token/accept', slow, (req, res) => {
    const q = quoteBy(req.params.token);
    if (!q) return notFound(res);
    const view = quoteView(q);
    if (q.status === 'accepted') return res.json({ ...view, portalToken: bookingPortal(q) });
    if (!view.canAccept) return res.status(409).json({ error: view.expired ? 'This quotation has expired. Please contact the studio for an updated one.' : 'This quotation can no longer be accepted.' });
    const name = str(req.body?.name, 120);
    if (!name || req.body?.agree !== true) return res.status(400).json({ error: 'Type your name and tick the box to accept.' });
    q.acceptedAt = new Date().toISOString();
    q.acceptedBy = name;
    q.acceptedIp = req.ip;
    const b = convertQuote(q);
    b.portalToken ||= token();
    save();
    notify('quote', `🎉 ${q.client.name || name} accepted quotation ${q.number}`, `Accepted online by ${name}. Booking ${b.code} was created with the standard deliverables.`, `bookings/${b.id}`);
    res.json({ ...quoteView(q), portalToken: b.portalToken });
  });
  r.post('/quote/:token/decline', slow, (req, res) => {
    const q = quoteBy(req.params.token);
    if (!q) return notFound(res);
    if (!['sent', 'draft'].includes(q.status)) return res.status(409).json({ error: 'This quotation can no longer be changed.' });
    q.status = 'rejected';
    q.declinedAt = new Date().toISOString();
    q.declineReason = text(req.body?.reason, 2000);
    save();
    notify('quote', `${q.client.name || 'A client'} declined quotation ${q.number}`, q.declineReason || 'No reason given.', `quotes/${q.id}`);
    res.json(quoteView(q));
  });
  const bookingPortal = (q) => {
    const b = db().bookings.find((x) => x.id === q.bookingId);
    if (!b) return '';
    b.portalToken ||= token();
    save();
    return b.portalToken;
  };

  // --- client portal
  r.get('/portal/:token', (req, res) => {
    const b = bookingBy(req.params.token);
    return b ? res.json(portalView(b)) : notFound(res);
  });
  r.get('/portal/:token/invoice', (req, res, next) => {
    const b = bookingBy(req.params.token);
    if (!b) return notFound(res);
    sendInvoice(res, b, req.query.inline).catch(next);
  });
  r.get('/portal/:token/quote', (req, res, next) => {
    const b = bookingBy(req.params.token);
    const q = b && db().quotes.find((x) => x.id === b.quoteId);
    if (!q) return notFound(res);
    sendQuote(res, q, req.query.inline).catch(next);
  });
  r.get('/portal/:token/receipt/:id', (req, res, next) => {
    const b = bookingBy(req.params.token);
    const t = b && db().transactions.find((x) => x.id === req.params.id && x.bookingId === b.id && x.type === 'income');
    if (!t) return notFound(res);
    sendReceipt(res, t, req.query.inline).catch(next);
  });
  r.get('/portal/:token/upi.svg', async (req, res, next) => {
    try {
      const b = bookingBy(req.params.token);
      const s = settings();
      if (!b || !s.upiId) return notFound(res);
      const amount = num(req.query.amount, 0, 1e9, 0);
      const QR = (await import('qrcode')).default;
      res.type('image/svg+xml').send(await QR.toString(upiLink(s, amount, `${b.code} ${b.client.name}`), { type: 'svg', margin: 1, width: 240 }));
    } catch (err) {
      next(err);
    }
  });
  r.get('/portal/:token/upi', (req, res) => {
    const b = bookingBy(req.params.token);
    const s = settings();
    if (!b || !s.upiId) return notFound(res);
    res.json({ link: upiLink(s, num(req.query.amount, 0, 1e9, 0), `${b.code} ${b.client.name}`) });
  });
  r.post('/portal/:token/claim', slow, (req, res) => {
    const b = bookingBy(req.params.token);
    if (!b) return notFound(res);
    const amount = money(req.body?.amount);
    if (!amount) return res.status(400).json({ error: 'Enter the amount you paid.' });
    const c = { id: newId(), bookingId: b.id, amount, reference: str(req.body?.reference, 80), method: 'UPI', date: dateStr(req.body?.date) || today(), status: 'pending', createdAt: new Date().toISOString() };
    db().claims.unshift(c);
    save();
    notify('payment', `${b.client.name || b.title} reports a payment of ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: settings().currency || 'INR', maximumFractionDigits: 0 }).format(amount)}`, `Booking ${b.code}. Reference: ${c.reference || 'none given'}. Check your bank or UPI app, then confirm it in Finance → Client payments.`, 'finance?tab=claims');
    res.status(201).json(portalView(b));
  });
  r.post('/portal/:token/razorpay', slow, async (req, res, next) => {
    try {
      const b = bookingBy(req.params.token);
      if (!b) return notFound(res);
      if (!razorpayEnabled) return res.status(400).json({ error: 'Online card payments are not set up.' });
      const { balance } = bookingTotals(b);
      const amount = Math.min(balance, money(req.body?.amount));
      if (!(amount >= 1)) return res.status(400).json({ error: 'Enter an amount to pay.' });
      const s = settings();
      const reference = `${b.code}-${crypto.randomBytes(4).toString('hex')}`;
      const origin = `${req.protocol}://${req.get('host')}`;
      const r2 = await fetch(`${RZP_API}/v1/payment_links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${RZP_KEY}:${RZP_SECRET}`).toString('base64') },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          currency: s.currency || 'INR',
          description: `${b.title} (${b.code})`.slice(0, 2048),
          reference_id: reference,
          customer: { name: b.client.name || undefined, email: b.client.email || undefined, contact: b.client.phone || undefined },
          notify: { sms: false, email: false },
          callback_url: `${s.siteUrl || origin}/api/client/razorpay/return`,
          callback_method: 'get',
        }),
        signal: AbortSignal.timeout(15000),
      });
      const out = await r2.json().catch(() => ({}));
      if (!r2.ok || !out.short_url) return res.status(502).json({ error: out?.error?.description || 'Could not start the payment. Please try again or pay by UPI.' });
      db().claims.unshift({ id: newId(), bookingId: b.id, amount, method: 'Razorpay', linkId: out.id, reference, status: 'link', createdAt: new Date().toISOString() });
      save();
      res.json({ url: out.short_url });
    } catch (err) {
      next(err);
    }
  });
  // Razorpay sends the client back here after paying.
  r.get('/razorpay/return', (req, res) => {
    const q = req.query;
    const linkId = String(q.razorpay_payment_link_id || '');
    const c = db().claims.find((x) => x.linkId && x.linkId === linkId);
    const b = c && db().bookings.find((x) => x.id === c.bookingId);
    if (!c || !b) return res.redirect('/');
    const payload = `${linkId}|${q.razorpay_payment_link_reference_id || ''}|${q.razorpay_payment_link_status || ''}|${q.razorpay_payment_id || ''}`;
    const expected = crypto.createHmac('sha256', RZP_SECRET).update(payload).digest('hex');
    const sig = String(q.razorpay_signature || '');
    const valid = sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (valid && q.razorpay_payment_link_status === 'paid' && c.status === 'link') {
      const t = recordPayment({ bookingId: b.id, amount: c.amount, method: 'Razorpay', note: `Online payment ${q.razorpay_payment_id}`, ref: String(q.razorpay_payment_id) });
      c.status = 'confirmed';
      c.transactionId = t.id;
      c.decidedAt = new Date().toISOString();
      save();
      notify('payment', `💰 ${b.client.name || b.title} paid ${c.amount} online`, `Booking ${b.code}. Razorpay payment ${q.razorpay_payment_id}. Receipt ${t.receiptNo}.`, `bookings/${b.id}`);
      b.portalToken ||= token();
      return res.redirect(`/client/${b.portalToken}?paid=1`);
    }
    res.redirect(`/client/${b.portalToken}?paid=${valid ? 'pending' : 'failed'}`);
  });
  r.post('/portal/:token/review', slow, (req, res) => {
    const b = bookingBy(req.params.token);
    if (!b) return notFound(res);
    const rating = Math.round(num(req.body?.rating, 1, 5, 5));
    const body = text(req.body?.text, 3000).trim();
    if (body.length < 10) return res.status(400).json({ error: 'Please write a few words.' });
    const d = db();
    let rv = d.reviews.find((x) => x.bookingId === b.id);
    if (rv?.approved) return res.status(409).json({ error: 'Your review is already published. Thank you!' });
    const first = b.events.map((e) => e.venue).find(Boolean) || '';
    rv ||= { id: newId(), bookingId: b.id, source: 'client', approved: false, featured: false, createdAt: new Date().toISOString() };
    Object.assign(rv, { name: str(req.body?.name, 120) || b.client.name, event: b.packageName || 'Wedding', location: first, rating, text: body, date: today(), updatedAt: new Date().toISOString() });
    if (!d.reviews.includes(rv)) d.reviews.unshift(rv);
    save();
    notify('review', `⭐ ${rating}/5 review from ${rv.name}`, `${body.slice(0, 300)}\n\nApprove it to show it on the website.`, 'reviews');
    res.status(201).json(portalView(b));
  });

  // --- private galleries
  const galleryBy = (t) => t && db().galleries.find((g) => g.token === t && g.published);
  const unlocked = (g, req) => {
    if (!g.passwordHash) return true;
    const k = verifyKey(String(req.get('x-gallery-key') || req.query.key || ''));
    return k?.g === g.id && (k.v || 0) === (g.keyVersion || 0);
  };
  const expired = (g) => g.expiresAt && g.expiresAt < today();
  const photosOf = (g) => {
    const byId = new Map(db().photos.map((p) => [p.id, p]));
    return g.photoIds.map((id) => byId.get(id)).filter(Boolean);
  };
  const PART = 100;

  r.get('/gallery/:token', (req, res) => {
    const g = galleryBy(req.params.token);
    if (!g) return notFound(res);
    const b = business();
    if (expired(g)) return res.status(410).json({ error: 'This gallery has expired. Please contact the studio.', business: b });
    if (!unlocked(g, req)) return res.status(401).json({ needsPassword: true, title: g.title, business: b });
    if (!req.query.key && !req.get('x-gallery-key')) {
      g.views = (g.views || 0) + 1;
      save();
    }
    const photos = photosOf(g);
    res.json({
      title: g.title, message: g.message, allowDownload: g.allowDownload, expiresAt: g.expiresAt || '',
      cover: photoOut(photos.find((p) => p.id === g.coverId) || photos[0]),
      photos: photos.map((p) => ({ ...photoOut(p), name: p.name || '' })),
      favourites: g.favourites || [], favouritesSubmittedAt: g.favouritesSubmittedAt || '', favouritesLimit: g.favouritesLimit || 0,
      parts: Math.ceil(photos.length / PART),
      business: b,
    });
  });
  r.post('/gallery/:token/unlock', limiter(10, 15 * 60 * 1000), (req, res) => {
    const g = galleryBy(req.params.token);
    if (!g) return notFound(res);
    if (!g.passwordHash || verifyPassword(String(req.body?.password || ''), g.passwordHash)) return res.json({ key: signKey({ g: g.id, v: g.keyVersion || 0 }, 7 * 24 * 3600) });
    res.status(401).json({ error: 'That password is not right.' });
  });
  r.post('/gallery/:token/favourite', limiter(2000, 60 * 60 * 1000), (req, res) => {
    const g = galleryBy(req.params.token);
    if (!g || expired(g)) return notFound(res);
    if (!unlocked(g, req)) return res.status(401).json({ needsPassword: true });
    const id = String(req.body?.photoId || '');
    if (!g.photoIds.includes(id)) return res.status(400).json({ error: 'Unknown photo' });
    const set = new Set(g.favourites || []);
    if (req.body?.on) {
      if (g.favouritesLimit && set.size >= g.favouritesLimit && !set.has(id)) return res.status(400).json({ error: `You can pick up to ${g.favouritesLimit} photos.` });
      set.add(id);
    } else set.delete(id);
    g.favourites = [...set];
    save();
    res.json({ favourites: g.favourites });
  });
  r.post('/gallery/:token/submit', slow, (req, res) => {
    const g = galleryBy(req.params.token);
    if (!g || expired(g)) return notFound(res);
    if (!unlocked(g, req)) return res.status(401).json({ needsPassword: true });
    g.favouritesSubmittedAt = new Date().toISOString();
    g.favouritesNote = text(req.body?.note, 2000);
    save();
    const b = db().bookings.find((x) => x.id === g.bookingId);
    notify('gallery', `❤️ ${b?.client.name || g.title} sent their photo selection (${(g.favourites || []).length} photos)`, g.favouritesNote || '', `galleries/${g.id}`);
    res.json({ favouritesSubmittedAt: g.favouritesSubmittedAt });
  });
  r.get('/gallery/:token/download', async (req, res, next) => {
    try {
      const g = galleryBy(req.params.token);
      if (!g || expired(g)) return notFound(res);
      if (!unlocked(g, req)) return res.status(401).json({ needsPassword: true });
      if (!g.allowDownload) return res.status(403).json({ error: 'Downloads are not enabled for this gallery.' });
      let photos = photosOf(g);
      if (req.query.only === 'favourites') photos = photos.filter((p) => (g.favourites || []).includes(p.id));
      const parts = Math.max(1, Math.ceil(photos.length / PART));
      const part = Math.min(parts, Math.max(1, Math.round(num(req.query.part, 1, 1000, 1))));
      const slice = photos.slice((part - 1) * PART, part * PART);
      const base = g.title.replace(/[^\w -]+/g, '').trim() || 'gallery';
      const single = req.query.photo && photos.find((p) => p.id === req.query.photo);
      if (single) {
        // Clients only ever get the public file: a WebP for photos uploaded with originals.
        const info = clientFileInfo(single, `${base}-${single.id.slice(0, 6)}`);
        res.set({ 'Content-Type': info.mime, 'Content-Disposition': attachment(info.name), 'Cache-Control': 'private, no-cache' });
        // S3 / R2: straight from storage with the right file name (the public URL can't set one).
        if (single.s3Key) {
          res.set('Cache-Control', 'private, no-store');
          res.removeHeader('Content-Disposition');
          res.removeHeader('Content-Type');
          return res.redirect(302, s3DownloadUrl(single.s3Bucket || S3.bucket, single.s3Key, attachment(info.name)));
        }
        // Local files: sendFile gives Content-Length, Range (resumable downloads) and ETag.
        const local = localPhotoPath(single);
        if (local) return res.sendFile(local, { cacheControl: false, dotfiles: 'allow' }, (err) => err && !res.headersSent && next(err));
        const stream = await openPhoto(single);
        if (stream.size) res.set('Content-Length', String(stream.size));
        stream.on('error', (err) => {
          console.error('[gallery download]', err.message);
          res.destroy();
        });
        stream.pipe(res);
        return;
      }
      res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${base}${req.query.only === 'favourites' ? ' - favourites' : ''}${parts > 1 ? ` - part ${part} of ${parts}` : ''}.zip"` });
      await writeZip(
        res,
        slice.map((p, i) => ({ name: clientFileInfo(p, `${base} ${String((part - 1) * PART + i + 1).padStart(4, '0')}`).name, open: () => openPhoto(p) })),
      );
    } catch (err) {
      if (res.headersSent) {
        console.error('[gallery zip]', err.message);
        res.destroy();
      } else next(err);
    }
  });

  return r;
}
