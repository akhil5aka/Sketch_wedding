// Reminders: what needs a nudge today, each with a ready-written message the
// studio can send on WhatsApp or email in one tap (no paid messaging API).
// Also emails a morning digest when SMTP is configured.
import { db, save, refresh } from './db.js';
import { DEFAULT_SETTINGS } from './seed.js';
import { bookingTotals } from './erp.js';
import { sendMail, emailEnabled, adminUrl } from './notify.js';
import { runBackup } from './team.js';

const TZ = process.env.TZ_STUDIO || 'Asia/Kolkata';
const localDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const localHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date()));
const addDays = (d, n) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const nice = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
const firstName = (n) => String(n || '').split(/\s*(?:&|and)\s*|\s+/)[0] || 'there';

// Digits for wa.me links; 10-digit Indian numbers get the country code.
export function waNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits;
}

export function reminders(origin) {
  const d = db();
  const s = { ...DEFAULT_SETTINGS, ...d.settings };
  const money = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: s.currency || 'INR', maximumFractionDigits: 0 }).format(n || 0);
  const t0 = localDate();
  const tomorrow = addDays(t0, 1);
  const done = d.meta?.remindersDone || {};
  const portal = (b) => (b.portalToken && origin ? `${origin}/client/${b.portalToken}` : '');
  const crewPhones = (crew) =>
    String(crew || '')
      .split(/[,&/+]/)
      .map((n) => n.trim().toLowerCase())
      .map((n) => d.users.find((u) => u.active !== false && (u.name?.toLowerCase() === n || u.username === n)))
      .filter((u) => u?.phone);
  const out = [];
  const add = (r) => !done[r.id] && out.push(r);

  for (const b of d.bookings) {
    if (['cancelled', 'closed', 'enquiry'].includes(b.status)) continue;
    const { paid, balance } = bookingTotals(b);
    const dates = b.events.map((e) => e.date).filter(Boolean).sort();
    const first = dates[0];
    const link = portal(b);
    const who = firstName(b.client.name);

    if (balance > 0 && paid === 0 && b.status === 'booked' && b.createdAt && addDays(b.createdAt.slice(0, 10), 3) <= t0) {
      const advance = Math.round((b.amount * (Number(s.advancePercent) || 0)) / 100) || balance;
      add({
        id: `advance:${b.id}`, kind: 'payment', priority: 2, bookingId: b.id,
        title: `Advance not received: ${b.title}`, detail: `Booked ${nice(b.createdAt.slice(0, 10))} · ${money(advance)} advance`,
        to: b.client, message: `Hi ${who}, thank you for choosing ${s.siteName}! To confirm your date${first ? ` (${nice(first)})` : ''}, the advance of ${money(advance)} is due.${link ? ` You can pay here: ${link}` : ''}`,
      });
    } else if (balance > 0 && first && first <= addDays(t0, 7)) {
      add({
        id: `balance:${b.id}:${t0.slice(0, 7)}`, kind: 'payment', priority: first < t0 ? 1 : 2, bookingId: b.id,
        title: `Payment due: ${b.title}`, detail: `${money(balance)} of ${money(b.amount)} still due · first event ${nice(first)}`,
        to: b.client, message: `Hi ${who}, a gentle reminder that ${money(balance)} is due for ${b.title}.${link ? ` You can see the details and pay here: ${link}` : ''} Thank you!`,
      });
    }

    for (const e of b.events) {
      if (e.date !== tomorrow && e.date !== t0) continue;
      const when = e.date === t0 ? 'today' : 'tomorrow';
      add({
        id: `shoot:${b.id}:${e.id}:${e.date}`, kind: 'shoot', priority: 1, bookingId: b.id,
        title: `Shoot ${when}: ${e.name}, ${b.title}`, detail: [e.time, e.venue, e.crew && `Crew: ${e.crew}`].filter(Boolean).join(' · '),
        to: b.client, message: `Hi ${who}, we're all set for your ${e.name.toLowerCase()} ${when}${e.time ? ` at ${e.time}` : ''}${e.venue ? ` at ${e.venue}` : ''}. See you there!`,
        crew: crewPhones(e.crew).map((u) => ({ name: u.name, phone: u.phone, message: `Hi ${firstName(u.name)}, reminder: ${e.name} for ${b.title} ${when}${e.time ? ` at ${e.time}` : ''}${e.venue ? `, ${e.venue}` : ''}. Client: ${b.client.name}${b.client.phone ? ` (${b.client.phone})` : ''}.` })),
      });
    }

    for (const x of b.deliverables) {
      if (x.status === 'delivered' || !x.dueDate || x.dueDate > addDays(t0, 3)) continue;
      const late = x.dueDate < t0;
      const assignee = crewPhones(x.assignee)[0];
      add({
        id: `delivery:${b.id}:${x.id}:${x.dueDate}`, kind: 'delivery', priority: late ? 1 : 3, bookingId: b.id,
        title: `${late ? 'Overdue' : 'Due soon'}: ${x.title}, ${b.title}`, detail: `Due ${nice(x.dueDate)}${x.assignee ? ` · ${x.assignee}` : ''}`,
        to: assignee ? { name: assignee.name, phone: assignee.phone } : null,
        message: assignee ? `Hi ${firstName(assignee.name)}, "${x.title}" for ${b.title} is ${late ? 'overdue' : `due ${nice(x.dueDate)}`}. How is it going?` : '',
      });
    }

    const allDelivered = b.deliverables.length > 0 && b.deliverables.every((x) => x.status === 'delivered');
    const reviewed = d.reviews.some((r) => r.bookingId === b.id);
    if (allDelivered && !reviewed && link) {
      add({
        id: `review:${b.id}`, kind: 'review', priority: 3, bookingId: b.id,
        title: `Ask for a review: ${b.title}`, detail: 'Everything is delivered',
        to: b.client, message: `Hi ${who}, it was a joy to be part of your celebration! If you have a minute, we'd love a few words about your experience: ${link}#review Thank you so much!`,
      });
    }
  }

  for (const q of d.quotes) {
    if (q.status !== 'sent') continue;
    const link = q.shareToken && origin ? `${origin}/q/${q.shareToken}` : '';
    const who = firstName(q.client.name);
    if (q.validUntil && q.validUntil >= t0 && q.validUntil <= addDays(t0, 2)) {
      add({
        id: `quote-expiry:${q.id}`, kind: 'quote', priority: 2, quoteId: q.id,
        title: `Quotation expires ${q.validUntil === t0 ? 'today' : nice(q.validUntil)}: ${q.client.name}`, detail: q.number,
        to: q.client, message: `Hi ${who}, just checking in on the quotation we sent${q.eventDate ? ` for ${nice(q.eventDate)}` : ''}. It's valid until ${nice(q.validUntil)}${link ? `, and you can confirm it online here: ${link}` : ''}. Happy to answer any questions!`,
      });
    } else if (q.updatedAt && addDays(q.updatedAt.slice(0, 10), 4) <= t0 && (!q.validUntil || q.validUntil >= t0)) {
      add({
        id: `quote-followup:${q.id}`, kind: 'quote', priority: 3, quoteId: q.id,
        title: `Follow up on quotation: ${q.client.name}`, detail: `${q.number} · ${q.viewedAt ? `opened ${nice(q.viewedAt.slice(0, 10))}` : 'not opened yet'}`,
        to: q.client, message: `Hi ${who}, hope you're doing well! Did you get a chance to look at our quotation?${link ? ` ${link}` : ''} Let us know if you'd like any changes.`,
      });
    }
  }

  const pending = d.claims.filter((c) => c.status === 'pending');
  if (pending.length) {
    add({ id: `claims:${pending.map((c) => c.id).join(',')}`, kind: 'payment', priority: 1, title: `${pending.length} payment${pending.length > 1 ? 's' : ''} reported by clients to confirm`, detail: 'Check your bank or UPI app, then confirm', link: 'finance?tab=claims', to: null, message: '' });
  }

  return out.sort((a, b) => a.priority - b.priority);
}

export function dismiss(id) {
  const d = db();
  d.meta = d.meta || {};
  d.meta.remindersDone = { ...(d.meta.remindersDone || {}), [id]: new Date().toISOString() };
  // Forget dismissals older than 90 days.
  const cutoff = Date.now() - 90 * 86400000;
  for (const [k, v] of Object.entries(d.meta.remindersDone)) if (Date.parse(v) < cutoff) delete d.meta.remindersDone[k];
  save();
}

/* ----------------------------- morning digest + daily jobs ----------------------------- */

async function digest() {
  const d = db();
  d.meta = d.meta || {};
  const t0 = localDate();
  if (!emailEnabled || d.meta.digestSent === t0 || localHour() < 8) return;
  const site = String(d.settings?.siteUrl || process.env.SITE_URL || '').replace(/\/+$/, '');
  const list = reminders(site);
  const unread = d.enquiries.filter((e) => !e.read).length;
  d.meta.digestSent = t0;
  save();
  if (!list.length && !unread) return;
  const lines = [
    unread ? `${unread} unread enquir${unread > 1 ? 'ies' : 'y'}` : '',
    ...list.map((r) => `• ${r.title}${r.detail ? ` (${r.detail})` : ''}`),
    '',
    adminUrl('reminders') && `Open: ${adminUrl('reminders')}`,
  ].filter((x) => x !== '');
  await sendMail({ subject: `Today at ${d.settings?.siteName || 'the studio'}: ${list.length} reminder${list.length === 1 ? '' : 's'}`, text: lines.join('\n') });
}

export function startDailyJobs(ready) {
  if (process.env.VERCEL) return;
  const tick = async () => {
    try {
      await ready;
      await refresh();
      await digest();
      await runBackup(false);
    } catch (err) {
      console.error('[daily]', err.message);
    }
  };
  setTimeout(tick, 60000).unref();
  setInterval(tick, 15 * 60 * 1000).unref();
}
