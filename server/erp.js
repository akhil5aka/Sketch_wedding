// Studio ERP: bookings (clients, event dates, deliverables), tasks, quotations,
// income/expense transactions, calendar events, and summaries built from them.
// Mounted under /api/admin/erp, so every route here requires the admin login.
import express from 'express';
import { db, save, newId } from './db.js';
import { str, text, num, oneOf, dateStr, timeStr, money } from './util.js';
import { ERP } from '../src/shared/erp.js';
import { DEFAULT_SETTINGS } from './seed.js';
import { quotePdf, loadLogo } from './quotePdf.js';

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

const clean = {
  bookings: (b, prev) => ({
    code: prev?.code || nextNumber('SW', db().bookings, 'code'),
    title: str(b.title, 200) || str(b.client?.name, 150) || 'Untitled booking',
    client: cleanClient(b.client),
    status: oneOf(b.status, ERP.bookingStatuses.map((s) => s.id), 'booked'),
    packageName: str(b.packageName, 200),
    amount: money(b.amount),
    events: list(b.events, 30).map((e) => ({ id: idOrNew(e.id), name: str(e.name, 100) || 'Event', date: dateStr(e.date), time: timeStr(e.time), venue: str(e.venue, 200) })),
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
    items: list(q.items, 100).map((i) => ({ id: idOrNew(i.id), description: str(i.description, 500), qty: num(i.qty, 0, 1e6, 1), rate: money(i.rate) })),
    discount: money(q.discount),
    taxRate: num(q.taxRate, 0, 100, 0),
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

export function quoteTotals(q) {
  const subtotal = q.items.reduce((s, i) => s + i.qty * i.rate, 0);
  const discount = Math.min(q.discount, subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * q.taxRate) / 100;
  return { subtotal, discount, taxable, tax, total: Math.round((taxable + tax) * 100) / 100 };
}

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
  quotes: (q) => ({ ...q, totals: quoteTotals(q) }),
  tasks: (t) => t,
  transactions: (t) => t,
  events: (e) => e,
};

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

  // Accepted quote -> booking (client, amount and event date carried over).
  r.get('/quotes/:id/pdf', async (req, res, next) => {
    try {
      const q = db().quotes.find((x) => x.id === req.params.id);
      if (!q) return res.status(404).json({ error: 'Not found' });
      const s = { ...DEFAULT_SETTINGS, ...db().settings };
      const logo = await loadLogo(db().photos.find((p) => p.id === s.logoId)?.url);
      const pdf = await quotePdf(q, quoteTotals(q), s, logo);
      const file = `Quotation-${q.number}-${(q.client.name || 'client').replace(/[^\w]+/g, '-')}.pdf`.replace(/-+/g, '-');
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${req.query.inline ? 'inline' : 'attachment'}; filename="${file}"`, 'Cache-Control': 'no-store' });
      res.end(pdf);
    } catch (err) {
      next(err);
    }
  });

  r.post('/quotes/:id/convert', (req, res) => {
    const q = db().quotes.find((i) => i.id === req.params.id);
    if (!q) return res.status(404).json({ error: 'Not found' });
    if (q.bookingId && bookingExists(q.bookingId)) return res.json(decorate.bookings(db().bookings.find((b) => b.id === q.bookingId)));
    const venue = db().enquiries.find((e) => e.id === q.enquiryId)?.location || '';
    const b = {
      id: newId(),
      ...clean.bookings({
        title: q.client.name ? `${q.client.name}${/wedding/i.test(q.client.name) ? '' : ' Wedding'}` : q.title,
        client: q.client,
        status: 'booked',
        amount: quoteTotals(q).total,
        packageName: q.title,
        events: q.eventDate ? [{ name: 'Wedding', date: q.eventDate, venue }] : [],
        deliverables: ERP.defaultDeliverables.map(({ title, days }) => ({ title, dueDate: q.eventDate ? addDays(q.eventDate, days) : '' })),
        quoteId: q.id,
        enquiryId: q.enquiryId,
      }),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db().bookings.push(b);
    q.status = 'accepted';
    q.bookingId = b.id;
    save();
    res.status(201).json(decorate.bookings(b));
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
  r.get('/overview', (_req, res) => {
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
      monthIncome: monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      monthExpense: monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
      outstanding,
      openQuotes: d.quotes.filter((q) => q.status === 'sent').length,
    });
  });

  return r;
}
