// Studio ERP: bookings (clients, event dates, deliverables), tasks, quotations,
// income/expense transactions, calendar events, and summaries built from them.
// Mounted under /api/admin/erp, so every route here requires the admin login.
import express from 'express';
import crypto from 'node:crypto';
import { db, save, newId } from './db.js';
import { str, text, num, oneOf, dateStr, timeStr, money } from './util.js';
import { ERP } from '../src/shared/erp.js';
import { DEFAULT_SETTINGS } from './seed.js';
import { quotePdf, invoicePdf, receiptPdf, loadLogo } from './quotePdf.js';
import { channelOf } from '../src/shared/erp.js';
import { quoteTotals as totalsOf, clientLines, clientQuote, sectionsOf, DEFAULT_RATE_CARD, DEFAULT_SECTIONS, QUOTE_TIERS, CLIENT_VIEWS, ITEM_KINDS, UNITS } from '../src/shared/quote.js';

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const idOrNew = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : newId());
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const bookingExists = (id) => (id && db().bookings.some((b) => b.id === id) ? id : null);

function nextNumber(prefix, items, field) {
  const year = new Date().getFullYear();
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  const max = items.reduce((m, x) => Math.max(m, Number((x[field] || '').match(re)?.[1] || 0)), 0);
  return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`;
}

const cleanClient = (c = {}) => ({ name: str(c.name, 150), phone: str(c.phone, 40), email: str(c.email, 200), address: str(c.address, 400) });

/* ----------------------------- sanitisers ----------------------------- */

const cleanQuoteItem = (i) => ({
  id: idOrNew(i.id),
  kind: oneOf(i.kind, ITEM_KINDS, 'item'),
  description: str(i.description, 500),
  qty: num(i.qty, 0, 1e6, 1),
  days: num(i.days, 0, 1000, 1),
  unit: oneOf(i.unit, UNITS, 'day'),
  cost: money(i.cost ?? i.rate),
});
// Sections of cost items, margin, discount, tax and what the client sees:
// shared by quotations and the Base/Medium/High/Premium templates.
const cleanPricing = (q) => ({
  sections: list(sectionsOf(q), 20).map((sec) => ({ id: idOrNew(sec.id), name: str(sec.name, 120) || 'Section', items: list(sec.items, 100).map(cleanQuoteItem) })),
  margin: num(q.margin, 0, 1000, 0),
  discount: money(q.discount),
  taxRate: num(q.taxRate, 0, 100, 0),
  clientView: oneOf(q.clientView, CLIENT_VIEWS.map((v) => v.id), 'items'),
  tier: oneOf(q.tier, QUOTE_TIERS.map((t) => t.id), ''),
});
const cleanTemplate = (t) => ({ ...cleanPricing(t), title: str(t.title, 200), notes: text(t.notes, 5000) });

const cleanRateCard = (c = {}) => ({
  crew: list(c.crew, 100).map((x) => ({ id: idOrNew(x.id), name: str(x.name, 200) || 'Crew', unit: oneOf(x.unit, UNITS, 'day'), cost: money(x.cost), section: str(x.section, 120) })),
  albums: list(c.albums, 100).map((x) => ({ id: idOrNew(x.id), name: str(x.name, 200) || 'Album', cost: money(x.cost) })),
  sections: list(c.sections, 20).map((x) => str(x, 120)).filter(Boolean),
  margin: num(c.margin, 0, 1000, 30),
});
export const rateCard = () => db().quoteSetup || { ...DEFAULT_RATE_CARD, sections: DEFAULT_SECTIONS, margin: 30 };

// Starting templates for the four tiers, built from the default rate card.
function defaultTemplates() {
  const crew = Object.fromEntries(DEFAULT_RATE_CARD.crew.map((c) => [c.id, c]));
  const album = Object.fromEntries(DEFAULT_RATE_CARD.albums.map((a) => [a.id, a]));
  const c = (id, qty, days) => ({ kind: 'crew', description: crew[id].name, qty, days, unit: crew[id].unit, cost: crew[id].cost });
  const a = (id, qty = 1) => ({ kind: 'album', description: album[id].name, qty, days: 1, unit: 'item', cost: album[id].cost });
  const make = (tier, title, margin, pre, prod, post) => ({
    tier, title, margin, discount: 0, taxRate: 0, clientView: 'sections', notes: '',
    sections: [
      { name: 'Pre-production', items: pre },
      { name: 'Production (shoot days)', items: prod },
      { name: 'Post-production', items: post },
    ],
  });
  return [
    make('basic', 'Base: wedding day photography', 30, [c('planning', 1, 1)], [c('candid', 1, 1), c('traditional', 1, 1)], [c('photoedit', 1, 3), a('standard')]),
    make('medium', 'Medium: photography & films', 30, [c('planning', 1, 1)], [c('candid', 1, 2), c('traditional', 1, 2), c('cinema', 1, 2)], [c('photoedit', 1, 5), c('videoedit', 1, 5), c('albumdesign', 1, 1), a('standard')]),
    make('high', 'High: full wedding coverage', 35, [c('planning', 1, 1), c('prewed', 1, 1)], [c('candid', 2, 2), c('traditional', 1, 2), c('cinema', 1, 2), c('video', 1, 2), c('drone', 1, 1)], [c('photoedit', 1, 7), c('videoedit', 1, 8), c('albumdesign', 1, 1), a('premium'), a('mini', 2)]),
    make('premium', 'Premium: the complete story', 40, [c('planning', 1, 2), c('prewed', 1, 2)], [c('candid', 2, 3), c('traditional', 2, 3), c('cinema', 2, 3), c('video', 1, 3), c('drone', 1, 2), c('assistant', 2, 3), c('travel', 4, 3)], [c('photoedit', 1, 10), c('videoedit', 1, 12), c('albumdesign', 1, 1), a('luxury'), a('mini', 2)]),
  ].map((t) => ({ ...cleanTemplate(t), updatedAt: '' }));
}
const quoteTemplates = () => (db().quoteTemplates ||= defaultTemplates());

const clean = {
  bookings: (b, prev) => ({
    code: prev?.code || nextNumber('SW', db().bookings, 'code'),
    title: str(b.title, 200) || str(b.client?.name, 150) || 'Untitled booking',
    client: cleanClient(b.client),
    status: oneOf(b.status, ERP.bookingStatuses.map((s) => s.id), 'booked'),
    packageName: str(b.packageName, 200),
    amount: money(b.amount),
    events: list(b.events, 30).map((e) => ({ id: idOrNew(e.id), name: str(e.name, 100) || 'Event', date: dateStr(e.date), time: timeStr(e.time), venue: str(e.venue, 200), crew: str(e.crew, 300) })),
    deliverables: list(b.deliverables, 50).map((d) => {
      const status = oneOf(d.status, ERP.deliverableStatuses.map((s) => s.id), 'pending');
      return {
        id: idOrNew(d.id),
        title: str(d.title, 150) || 'Deliverable',
        dueDate: dateStr(d.dueDate),
        status,
        assignee: str(d.assignee, 100),
        notes: str(d.notes, 1000),
        deliveredAt: status === 'delivered' ? dateStr(d.deliveredAt) || today() : '',
      };
    }),
    notes: text(b.notes, 10000),
    source: str(b.source, 60),
    quoteId: typeof b.quoteId === 'string' ? b.quoteId.slice(0, 64) : null,
    enquiryId: typeof b.enquiryId === 'string' ? b.enquiryId.slice(0, 64) : null,
  }),
  tasks: (t) => ({
    title: str(t.title, 250) || 'Untitled task',
    notes: text(t.notes, 5000),
    dueDate: dateStr(t.dueDate),
    priority: oneOf(t.priority, ['low', 'normal', 'high'], 'normal'),
    status: oneOf(t.status, ERP.taskStatuses.map((s) => s.id), 'todo'),
    bookingId: bookingExists(t.bookingId),
    assignee: str(t.assignee, 100),
    order: num(t.order, -1e9, 1e9, Date.now()),
  }),
  quotes: (q, prev) => ({
    number: prev?.number || nextNumber('Q', db().quotes, 'number'),
    title: str(q.title, 200),
    client: cleanClient(q.client),
    bookingId: bookingExists(q.bookingId),
    enquiryId: typeof q.enquiryId === 'string' ? q.enquiryId.slice(0, 64) : null,
    issueDate: dateStr(q.issueDate) || prev?.issueDate || today(),
    validUntil: dateStr(q.validUntil),
    eventDate: dateStr(q.eventDate),
    ...cleanPricing(q),
    notes: text(q.notes, 5000),
    terms: text(q.terms, 5000),
    status: oneOf(q.status, ERP.quoteStatuses.map((s) => s.id), 'draft'),
  }),
  transactions: (t) => ({
    type: oneOf(t.type, ['income', 'expense'], 'income'),
    amount: money(t.amount),
    date: dateStr(t.date) || today(),
    category: str(t.category, 80) || (t.type === 'expense' ? 'Other' : 'Booking payment'),
    method: str(t.method, 40),
    bookingId: bookingExists(t.bookingId),
    note: str(t.note, 500),
  }),
  events: (e) => ({
    title: str(e.title, 200) || 'Event',
    date: dateStr(e.date) || today(),
    time: timeStr(e.time),
    notes: str(e.notes, 2000),
    bookingId: bookingExists(e.bookingId),
  }),
};

/* ----------------------------- computed fields ----------------------------- */

export const quoteTotals = totalsOf;

function bookingMoney(b) {
  const paid = db().transactions.filter((t) => t.type === 'income' && t.bookingId === b.id).reduce((s, t) => s + t.amount, 0);
  const spent = db().transactions.filter((t) => t.type === 'expense' && t.bookingId === b.id).reduce((s, t) => s + t.amount, 0);
  return { paid, spent, balance: Math.max(0, b.amount - paid) };
}

const decorate = {
  bookings: (b) => {
    const dates = b.events.map((e) => e.date).filter(Boolean).sort();
    return {
      ...b,
      ...bookingMoney(b),
      firstDate: dates[0] || '',
      lastDate: dates.at(-1) || '',
      openDeliverables: b.deliverables.filter((d) => d.status !== 'delivered').length,
    };
  },
  quotes: (q) => ({ ...q, sections: sectionsOf(q), margin: q.margin || 0, clientView: q.clientView || 'items', tier: q.tier || '', totals: quoteTotals(q) }),
  tasks: (t) => t,
  transactions: (t) => t,
  events: (e) => e,
};

/* ----------------------------- shared helpers ----------------------------- */

export const token = () => crypto.randomBytes(18).toString('base64url');

// Accepted quote -> booking (client, amount and event date carried over).
export function convertQuote(q, extra = {}) {
  const existing = q.bookingId && db().bookings.find((b) => b.id === q.bookingId);
  if (existing) return existing;
  const e = db().enquiries.find((x) => x.id === q.enquiryId);
  const b = {
    id: newId(),
    ...clean.bookings({
      title: q.client.name ? `${q.client.name}${/wedding/i.test(q.client.name) ? '' : ' Wedding'}` : q.title,
      client: q.client,
      status: 'booked',
      amount: quoteTotals(q).total,
      packageName: q.title,
      events: q.eventDate ? [{ name: 'Wedding', date: q.eventDate, venue: e?.location || '' }] : [],
      deliverables: ERP.defaultDeliverables.map(({ title, days }) => ({ title, dueDate: q.eventDate ? addDays(q.eventDate, days) : '' })),
      source: e ? channelOf(e) : '',
      quoteId: q.id,
      enquiryId: q.enquiryId,
    }),
    ...extra,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db().bookings.push(b);
  q.status = 'accepted';
  q.bookingId = b.id;
  save();
  return b;
}

export function recordPayment({ bookingId, amount, method, note, date, ref }) {
  const t = {
    id: newId(),
    ...clean.transactions({ type: 'income', amount, date: date || today(), category: 'Booking payment', method, bookingId, note }),
    ...(ref ? { ref } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  t.receiptNo = nextNumber('RCPT', db().transactions, 'receiptNo');
  db().transactions.push(t);
  save();
  return t;
}

export const bookingTotals = (b) => bookingMoney(b);

// The invoice for a booking: the accepted quotation's lines when there is
// one, otherwise one line for the package. Numbered on first use.
export function invoiceFor(b) {
  const d = db();
  if (!b.invoiceNumber) {
    b.invoiceNumber = nextNumber('INV', d.bookings, 'invoiceNumber');
    b.invoiceDate = today();
    save();
  }
  const q = b.quoteId && d.quotes.find((x) => x.id === b.quoteId);
  const fromQuote = q && Math.abs(quoteTotals(q).total - b.amount) < 1;
  const items = fromQuote ? clientLines(q) : [{ description: b.packageName || b.title, qty: 1, rate: b.amount }];
  const taxRate = fromQuote ? q.taxRate : 0;
  const totals = fromQuote ? quoteTotals(q) : { subtotal: b.amount, discount: 0, taxable: b.amount, tax: 0, total: b.amount };
  const payments = d.transactions
    .filter((t) => t.type === 'income' && t.bookingId === b.id)
    .sort((x, y) => x.date.localeCompare(y.date))
    .map((t) => ({ id: t.id, date: t.date, amount: t.amount, method: t.method, receiptNo: receiptNumber(t) }));
  return { number: b.invoiceNumber, date: b.invoiceDate, booking: b, items, totals, taxRate, payments };
}

export function receiptNumber(t) {
  if (!t.receiptNo) {
    const d = db();
    // Number older payments in date order, so receipts read chronologically.
    for (const x of d.transactions.filter((i) => i.type === 'income' && !i.receiptNo).sort((a, b) => a.date.localeCompare(b.date))) {
      x.receiptNo = nextNumber('RCPT', d.transactions, 'receiptNo');
    }
    save();
  }
  return t.receiptNo;
}

const settingsNow = () => ({ ...DEFAULT_SETTINGS, ...db().settings });
const fileName = (...parts) => parts.join('-').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-') + '.pdf';
const sendPdf = (res, buf, name, inline) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`, 'Cache-Control': 'no-store' });
  res.end(buf);
};
const logoNow = (s) => loadLogo(db().photos.find((p) => p.id === s.logoId)?.url);

export async function sendQuote(res, q, inline) {
  const s = settingsNow();
  sendPdf(res, await quotePdf(q, clientQuote(q), s, await logoNow(s)), fileName('Quotation', q.number, q.client.name || 'client'), inline);
}
export async function sendInvoice(res, b, inline) {
  const s = settingsNow();
  sendPdf(res, await invoicePdf(invoiceFor(b), s, await logoNow(s)), fileName('Invoice', b.invoiceNumber || '', b.client.name || b.title), inline);
}
export async function sendReceipt(res, t, inline) {
  const s = settingsNow();
  receiptNumber(t);
  const b = db().bookings.find((x) => x.id === t.bookingId);
  const paidUpTo = b ? db().transactions.filter((x) => x.type === 'income' && x.bookingId === b.id && (x.date < t.date || (x.date === t.date && x.receiptNo <= t.receiptNo))).reduce((sum, x) => sum + x.amount, 0) : 0;
  sendPdf(res, await receiptPdf(t, b, s, await logoNow(s), b ? Math.max(0, b.amount - paidUpTo) : 0), fileName('Receipt', t.receiptNo, b?.client.name || ''), inline);
}

/* ----------------------------- router ----------------------------- */

export function erpRouter() {
  const r = express.Router();

  for (const name of Object.keys(clean)) {
    const coll = () => db()[name];
    r.get(`/${name}`, (_req, res) => res.json(coll().map(decorate[name])));
    r.get(`/${name}/:id`, (req, res) => {
      const x = coll().find((i) => i.id === req.params.id);
      return x ? res.json(decorate[name](x)) : res.status(404).json({ error: 'Not found' });
    });
    r.post(`/${name}`, (req, res) => {
      const x = { id: newId(), ...clean[name](req.body || {}), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      if (name === 'transactions' && !x.amount) return res.status(400).json({ error: 'Enter an amount greater than zero.' });
      if (name === 'transactions' && x.type === 'income') x.receiptNo = nextNumber('RCPT', coll(), 'receiptNo');
      coll().push(x);
      save();
      res.status(201).json(decorate[name](x));
    });
    r.put(`/${name}/:id`, (req, res) => {
      const x = coll().find((i) => i.id === req.params.id);
      if (!x) return res.status(404).json({ error: 'Not found' });
      Object.assign(x, clean[name](req.body || {}, x), { updatedAt: new Date().toISOString() });
      save();
      res.json(decorate[name](x));
    });
    r.delete(`/${name}/:id`, (req, res) => {
      const d = db();
      const before = d[name].length;
      d[name] = d[name].filter((i) => i.id !== req.params.id);
      if (d[name].length === before) return res.status(404).json({ error: 'Not found' });
      if (name === 'bookings') {
        // Keep money and task history, just unlink it from the deleted booking.
        for (const c of ['tasks', 'transactions', 'events', 'quotes']) for (const i of d[c]) if (i.bookingId === req.params.id) i.bookingId = null;
      }
      save();
      res.json({ ok: true });
    });
  }

  // Rate card (crew and album costs) and the Base/Medium/High/Premium templates.
  r.get('/quote-setup', (_req, res) => res.json(rateCard()));
  r.put('/quote-setup', (req, res) => {
    db().quoteSetup = cleanRateCard(req.body || {});
    save();
    res.json(db().quoteSetup);
  });
  const templateOut = (t) => ({ ...t, totals: quoteTotals(t) });
  r.get('/quote-templates', (_req, res) => res.json(QUOTE_TIERS.map((x) => quoteTemplates().find((t) => t.tier === x.id)).filter(Boolean).map(templateOut)));
  r.put('/quote-templates/:tier', (req, res) => {
    if (!QUOTE_TIERS.some((x) => x.id === req.params.tier)) return res.status(404).json({ error: 'Unknown tier' });
    const t = { ...cleanTemplate({ ...(req.body || {}), tier: req.params.tier }), updatedAt: new Date().toISOString() };
    db().quoteTemplates = [...quoteTemplates().filter((x) => x.tier !== t.tier), t];
    save();
    res.json(templateOut(t));
  });

  r.get('/quotes/:id/pdf', async (req, res, next) => {
    try {
      const q = db().quotes.find((x) => x.id === req.params.id);
      if (!q) return res.status(404).json({ error: 'Not found' });
      await sendQuote(res, q, req.query.inline);
    } catch (err) {
      next(err);
    }
  });

  r.post('/quotes/:id/convert', (req, res) => {
    const q = db().quotes.find((i) => i.id === req.params.id);
    if (!q) return res.status(404).json({ error: 'Not found' });
    const existed = q.bookingId && bookingExists(q.bookingId);
    const b = convertQuote(q);
    res.status(existed ? 200 : 201).json(decorate.bookings(b));
  });

  // Client links: a quotation page the client can accept, and a booking page
  // (client portal) with payments, documents, galleries and a review form.
  r.post('/quotes/:id/share', (req, res) => {
    const q = db().quotes.find((i) => i.id === req.params.id);
    if (!q) return res.status(404).json({ error: 'Not found' });
    q.shareToken ||= token();
    if (q.status === 'draft') q.status = 'sent';
    save();
    res.json(decorate.quotes(q));
  });
  r.post('/bookings/:id/portal', (req, res) => {
    const b = db().bookings.find((i) => i.id === req.params.id);
    if (!b) return res.status(404).json({ error: 'Not found' });
    b.portalToken ||= token();
    save();
    res.json({ portalToken: b.portalToken });
  });

  r.get('/bookings/:id/invoice', async (req, res, next) => {
    try {
      const b = db().bookings.find((i) => i.id === req.params.id);
      if (!b) return res.status(404).json({ error: 'Not found' });
      await sendInvoice(res, b, req.query.inline);
    } catch (err) {
      next(err);
    }
  });
  r.get('/transactions/:id/receipt', async (req, res, next) => {
    try {
      const t = db().transactions.find((i) => i.id === req.params.id && i.type === 'income');
      if (!t) return res.status(404).json({ error: 'Not found' });
      await sendReceipt(res, t, req.query.inline);
    } catch (err) {
      next(err);
    }
  });

  // Payments a client reported through their page (UPI), waiting for a check.
  r.get('/claims', (_req, res) => {
    const d = db();
    res.json(d.claims.map((c) => ({ ...c, booking: d.bookings.find((b) => b.id === c.bookingId)?.title || '(deleted booking)' })));
  });
  r.post('/claims/:id/:action', (req, res) => {
    const c = db().claims.find((i) => i.id === req.params.id);
    if (!c || c.status !== 'pending') return res.status(404).json({ error: 'Not found' });
    if (req.params.action === 'confirm') {
      const t = recordPayment({ bookingId: c.bookingId, amount: money(req.body?.amount) || c.amount, method: c.method || 'UPI', note: c.reference ? `Ref ${c.reference}` : 'Reported by client', date: dateStr(req.body?.date) || c.date || today() });
      c.status = 'confirmed';
      c.transactionId = t.id;
    } else if (req.params.action === 'reject') c.status = 'rejected';
    else return res.status(400).json({ error: 'Unknown action' });
    c.decidedAt = new Date().toISOString();
    save();
    res.json(c);
  });

  // Where enquiries and bookings come from.
  r.get('/sources', (req, res) => {
    const year = num(req.query.year, 2000, 2100, new Date().getFullYear());
    const d = db();
    const rows = {};
    const at = (k) => (rows[k] ||= { source: k, enquiries: 0, bookings: 0, revenue: 0 });
    for (const e of d.enquiries) if (e.createdAt?.startsWith(String(year))) at(channelOf(e)).enquiries++;
    for (const b of d.bookings) {
      if (b.status === 'cancelled' || b.status === 'enquiry') continue;
      if (!(b.createdAt || '').startsWith(String(year))) continue;
      const e = b.enquiryId && d.enquiries.find((x) => x.id === b.enquiryId);
      const r2 = at(b.source || (e ? channelOf(e) : 'Not recorded'));
      r2.bookings++;
      r2.revenue += b.amount;
    }
    res.json({ year, rows: Object.values(rows).sort((a, b) => b.bookings - a.bookings || b.enquiries - a.enquiries) });
  });

  // Everything dated, for the calendar.
  r.get('/calendar', (req, res) => {
    const from = dateStr(req.query.from) || addDays(today(), -45);
    const to = dateStr(req.query.to) || addDays(today(), 75);
    const inRange = (d) => d && d >= from && d <= to;
    const d = db();
    const items = [];
    for (const b of d.bookings) {
      if (b.status === 'cancelled') continue;
      for (const e of b.events) if (inRange(e.date)) items.push({ kind: 'shoot', date: e.date, time: e.time, title: `${e.name}: ${b.title}`, detail: e.venue, bookingId: b.id, id: `${b.id}:${e.id}` });
      for (const x of b.deliverables)
        if (inRange(x.dueDate)) items.push({ kind: 'delivery', date: x.dueDate, title: `${x.title}: ${b.title}`, detail: x.status, done: x.status === 'delivered', bookingId: b.id, id: `${b.id}:${x.id}` });
    }
    for (const t of d.tasks) if (inRange(t.dueDate)) items.push({ kind: 'task', date: t.dueDate, title: t.title, detail: t.priority, done: t.status === 'done', bookingId: t.bookingId, taskId: t.id, id: t.id });
    for (const e of d.events) if (inRange(e.date)) items.push({ kind: 'event', date: e.date, time: e.time, title: e.title, detail: e.notes, bookingId: e.bookingId, eventId: e.id, id: e.id });
    for (const q of d.quotes) if (inRange(q.validUntil) && (q.status === 'sent' || q.status === 'draft')) items.push({ kind: 'quote', date: q.validUntil, title: `Quote ${q.number} expires: ${q.client.name}`, quoteId: q.id, id: q.id });
    items.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    res.json(items);
  });

  // Finance summary for a year: monthly income/expense, categories, receivables.
  r.get('/finance', (req, res) => {
    const year = num(req.query.year, 2000, 2100, new Date().getFullYear());
    const tx = db().transactions.filter((t) => t.date.startsWith(String(year)));
    const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, income: 0, expense: 0 }));
    const categories = {};
    for (const t of tx) {
      const m = months[Number(t.date.slice(5, 7)) - 1];
      m[t.type] += t.amount;
      const key = `${t.type}:${t.category}`;
      categories[key] = (categories[key] || 0) + t.amount;
    }
    const income = months.reduce((s, m) => s + m.income, 0);
    const expense = months.reduce((s, m) => s + m.expense, 0);
    const receivables = db()
      .bookings.filter((b) => !['cancelled', 'enquiry'].includes(b.status))
      .map(decorate.bookings)
      .filter((b) => b.balance > 0)
      .sort((a, b) => (a.firstDate || '9').localeCompare(b.firstDate || '9'))
      .map((b) => ({ id: b.id, code: b.code, title: b.title, client: b.client.name, amount: b.amount, paid: b.paid, balance: b.balance, firstDate: b.firstDate }));
    res.json({
      year,
      months,
      income,
      expense,
      profit: income - expense,
      outstanding: receivables.reduce((s, b) => s + b.balance, 0),
      categories: Object.entries(categories).map(([k, amount]) => ({ type: k.split(':')[0], category: k.slice(k.indexOf(':') + 1), amount })).sort((a, b) => b.amount - a.amount),
      receivables,
      years: [...new Set([year, new Date().getFullYear(), ...db().transactions.map((t) => Number(t.date.slice(0, 4)))])].sort(),
    });
  });

  // Dashboard digest.
  r.get('/overview', (req, res) => {
    const owner = req.user?.role === 'owner';
    const d = db();
    const t0 = today();
    const in14 = addDays(t0, 14);
    const in30 = addDays(t0, 30);
    const month = t0.slice(0, 7);
    const active = d.bookings.filter((b) => b.status !== 'cancelled');
    const shoots = active
      .flatMap((b) => b.events.filter((e) => e.date >= t0 && e.date <= in30).map((e) => ({ date: e.date, time: e.time, title: `${e.name}: ${b.title}`, venue: e.venue, bookingId: b.id })))
      .sort((a, b) => a.date.localeCompare(b.date));
    const deliveries = active
      .flatMap((b) => b.deliverables.filter((x) => x.status !== 'delivered' && x.dueDate && x.dueDate <= in14).map((x) => ({ ...x, booking: b.title, bookingId: b.id, overdue: x.dueDate < t0 })))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const tasks = d.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate <= addDays(t0, 7)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const monthTx = d.transactions.filter((t) => t.date.startsWith(month));
    const outstanding = active.filter((b) => b.status !== 'enquiry').reduce((s, b) => s + bookingMoney(b).balance, 0);
    res.json({
      shoots,
      deliveries,
      tasks,
      // Money figures are for the owner only.
      monthIncome: owner ? monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0) : null,
      monthExpense: owner ? monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0) : null,
      outstanding: owner ? outstanding : null,
      openQuotes: d.quotes.filter((q) => q.status === 'sent').length,
    });
  });

  return r;
}
