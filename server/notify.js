// Studio alerts: every client action (enquiry, quote accepted, payment,
// review, photo selection) lands in the admin inbox, and is emailed to the
// studio when SMTP is configured:
//   SMTP_URL      smtps://user:app-password@smtp.gmail.com:465
//   NOTIFY_EMAIL  where alerts and the daily digest go (default: SMTP user)
//   MAIL_FROM     optional sender, e.g. "Sketch Wedding <studio@example.com>"
import { db, save, newId } from './db.js';

let transport = null;
const SMTP_URL = process.env.SMTP_URL || '';
export const emailEnabled = Boolean(SMTP_URL);

async function mailer() {
  if (!emailEnabled) return null;
  if (!transport) {
    const nodemailer = (await import('nodemailer')).default;
    transport = nodemailer.createTransport(SMTP_URL);
  }
  return transport;
}

function smtpUser() {
  try {
    return decodeURIComponent(new URL(SMTP_URL).username);
  } catch {
    return '';
  }
}
export const notifyAddress = () => process.env.NOTIFY_EMAIL || smtpUser();

export async function sendMail({ to, subject, text, attachments }) {
  const t = await mailer();
  const dest = to || notifyAddress();
  if (!t || !dest) return false;
  await t.sendMail({ from: process.env.MAIL_FROM || smtpUser(), to: dest, subject, text, attachments });
  return true;
}

const ADMIN_PATH = (process.env.VITE_ADMIN_PATH || '/studio').replace(/\/$/, '');
// Full address of an admin page ("bookings/123"), when the site address is known.
export const adminUrl = (link) => {
  const site = String(db().settings?.siteUrl || process.env.SITE_URL || '').replace(/\/+$/, '');
  return site ? `${site}${ADMIN_PATH}/${link}` : '';
};

// kind: enquiry | quote | payment | review | gallery | system
// link: admin page relative to the admin root, e.g. "bookings/<id>".
export function notify(kind, title, body = '', link = '') {
  const d = db();
  d.notifications = d.notifications || [];
  d.notifications.unshift({ id: newId(), kind, title: String(title).slice(0, 200), body: String(body).slice(0, 2000), link, read: false, at: new Date().toISOString() });
  d.notifications = d.notifications.slice(0, 300);
  save();
  const url = link && adminUrl(link);
  sendMail({ subject: title, text: [body, url && `Open: ${url}`].filter(Boolean).join('\n\n') }).catch((err) => console.error('[mail]', err.message));
}
