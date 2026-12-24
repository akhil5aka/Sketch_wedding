// Team accounts, role permissions, "my work" for team members, and backups.
//
// Roles:
//   owner   - the ADMIN_USER login from the environment: everything.
//   manager - runs the studio and the website, but no money pages
//             (finance, payments, payment confirmations), team or backups.
//   team    - editors and shooters: only "My work" (their shoots, tasks and
//             deliverables, matched by name).
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, save, newId, DATA_DIR, STORAGE } from './db.js';
import { hashPassword, verifyPassword, ownerName } from './auth.js';
import { str, bool } from './util.js';
import { sendMail, emailEnabled } from './notify.js';
import { cloudinaryEnabled, cloudinaryUploadRaw } from './cloudinary.js';
import { ERP } from '../src/shared/erp.js';

export const ROLES = ['manager', 'team'];
const MANAGER_BLOCKED = /^\/(team|backup|restore|instagram|storage)(\/|$)|^\/erp\/(transactions|finance|claims|sources)(\/|$)/;
const TEAM_ALLOWED = /^\/(my-work|account|counts)(\/|$)/;

export function permissions(req, res, next) {
  const role = req.user?.role;
  if (role === 'owner') return next();
  if (role === 'manager' && !MANAGER_BLOCKED.test(req.path)) return next();
  if (role === 'team' && TEAM_ALLOWED.test(req.path)) return next();
  res.status(403).json({ error: "Your account doesn't have access to this." });
}

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const userOut = (u) => ({ id: u.id, username: u.username, name: u.name, phone: u.phone, role: u.role, active: u.active !== false, createdAt: u.createdAt });
const validUsername = (u) => /^[a-z0-9._-]{3,40}$/.test(u);

// Is this person named in an "assigned to" / crew field? ("Ravi, Anu" matches Ravi)
const names = (field) => String(field || '').toLowerCase().split(/[,&/+]|\band\b/).map((x) => x.trim()).filter(Boolean);
const assignedTo = (field, user) => {
  const n = names(field);
  return n.includes(user.name.toLowerCase()) || n.includes(user.username.toLowerCase());
};

export function teamRouter() {
  const r = express.Router();

  /* ---------- team accounts (owner) ---------- */
  r.get('/team', (_req, res) => res.json({ owner: ownerName(), users: (db().users || []).map(userOut) }));
  r.post('/team', (req, res) => {
    const b = req.body || {};
    const username = str(b.username, 40).toLowerCase();
    if (!validUsername(username)) return res.status(400).json({ error: 'Username: 3–40 letters, numbers, dots, dashes or underscores.' });
    if (username === ownerName().toLowerCase() || db().users.some((u) => u.username === username)) return res.status(400).json({ error: 'That username is taken.' });
    if (String(b.password || '').length < 8) return res.status(400).json({ error: 'Password: at least 8 characters.' });
    const u = {
      id: newId(),
      username,
      name: str(b.name, 100) || username,
      phone: str(b.phone, 40),
      role: ROLES.includes(b.role) ? b.role : 'team',
      passwordHash: hashPassword(b.password),
      active: true,
      sessionVersion: 0,
      createdAt: new Date().toISOString(),
    };
    db().users.push(u);
    save();
    res.status(201).json(userOut(u));
  });
  r.put('/team/:id', (req, res) => {
    const u = db().users.find((x) => x.id === req.params.id);
    if (!u) return res.status(404).json({ error: 'Not found' });
    const b = req.body || {};
    if (typeof b.name === 'string') u.name = str(b.name, 100) || u.username;
    if (typeof b.phone === 'string') u.phone = str(b.phone, 40);
    if (ROLES.includes(b.role) && b.role !== u.role) {
      u.role = b.role;
      u.sessionVersion = (u.sessionVersion || 0) + 1;
    }
    if (typeof b.active === 'boolean' && b.active !== (u.active !== false)) {
      u.active = b.active;
      u.sessionVersion = (u.sessionVersion || 0) + 1;
    }
    if (b.password) {
      if (String(b.password).length < 8) return res.status(400).json({ error: 'Password: at least 8 characters.' });
      u.passwordHash = hashPassword(b.password);
      u.sessionVersion = (u.sessionVersion || 0) + 1;
    }
    save();
    res.json(userOut(u));
  });
  r.delete('/team/:id', (req, res) => {
    const before = db().users.length;
    db().users = db().users.filter((x) => x.id !== req.params.id);
    if (db().users.length === before) return res.status(404).json({ error: 'Not found' });
    save();
    res.json({ ok: true });
  });

  /* ---------- own account ---------- */
  r.post('/account/password', (req, res) => {
    const u = req.user?.id && db().users.find((x) => x.id === req.user.id);
    if (!u) return res.status(400).json({ error: "The owner's password is set on the server (ADMIN_PASSWORD)." });
    const { current, password } = req.body || {};
    if (!verifyPassword(current || '', u.passwordHash)) return res.status(400).json({ error: 'Your current password is not right.' });
    if (String(password || '').length < 8) return res.status(400).json({ error: 'New password: at least 8 characters.' });
    u.passwordHash = hashPassword(password);
    save();
    res.json({ ok: true });
  });

  /* ---------- my work (anyone signed in; team members see only theirs) ---------- */
  r.get('/my-work', (req, res) => {
    const user = req.user;
    const d = db();
    const t0 = today();
    const active = d.bookings.filter((b) => !['cancelled', 'closed'].includes(b.status));
    const shoots = active
      .flatMap((b) => b.events.filter((e) => e.date >= t0 && assignedTo(e.crew, user)).map((e) => ({ id: `${b.id}:${e.id}`, date: e.date, time: e.time, name: e.name, venue: e.venue, crew: e.crew, booking: b.title, phone: b.client.phone })))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const deliverables = active
      .flatMap((b) => b.deliverables.filter((x) => x.status !== 'delivered' && assignedTo(x.assignee, user)).map((x) => ({ ...x, bookingId: b.id, booking: b.title, lastEvent: b.events.map((e) => e.date).filter(Boolean).sort().at(-1) || '' })))
      .sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    const tasks = d.tasks.filter((x) => x.status !== 'done' && assignedTo(x.assignee, user)).map((x) => ({ ...x, booking: d.bookings.find((b) => b.id === x.bookingId)?.title || '' })).sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    res.json({ name: user.name, shoots, deliverables, tasks, statuses: { deliverable: ERP.deliverableStatuses, task: ERP.taskStatuses } });
  });
  r.patch('/my-work/tasks/:id', (req, res) => {
    const t = db().tasks.find((x) => x.id === req.params.id);
    if (!t || (req.user.role === 'team' && !assignedTo(t.assignee, req.user))) return res.status(404).json({ error: 'Not found' });
    if (ERP.taskStatuses.some((s) => s.id === req.body?.status)) t.status = req.body.status;
    t.updatedAt = new Date().toISOString();
    save();
    res.json(t);
  });
  r.patch('/my-work/deliverables/:bookingId/:id', (req, res) => {
    const b = db().bookings.find((x) => x.id === req.params.bookingId);
    const x = b?.deliverables.find((i) => i.id === req.params.id);
    if (!x || (req.user.role === 'team' && !assignedTo(x.assignee, req.user))) return res.status(404).json({ error: 'Not found' });
    if (ERP.deliverableStatuses.some((s) => s.id === req.body?.status)) {
      x.status = req.body.status;
      x.deliveredAt = x.status === 'delivered' ? today() : '';
    }
    b.updatedAt = new Date().toISOString();
    save();
    res.json(x);
  });

  /* ---------- backups (owner) ---------- */
  r.get('/backup', (_req, res) => {
    const d = db();
    res.json({ ...backupStatus(), counts: { bookings: d.bookings.length, quotes: d.quotes.length, transactions: d.transactions.length, stories: d.stories.length, photos: d.photos.length, galleries: d.galleries.length } });
  });
  r.get('/backup/download', (_req, res) => {
    const name = `sketch-wedding-backup-${today()}.json`;
    res.set({ 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name}"` });
    res.send(JSON.stringify(backupData(), null, 1));
  });
  r.post('/backup/run', async (_req, res, next) => {
    try {
      res.json(await runBackup(true));
    } catch (err) {
      next(err);
    }
  });
  r.post('/restore', express.json({ limit: '100mb' }), (req, res) => {
    const data = req.body?.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.photos) || !Array.isArray(data.stories) || !data.settings) return res.status(400).json({ error: "That file isn't a backup from this site." });
    if (bool(req.body?.confirm) !== true) return res.status(400).json({ error: 'Confirm the restore first.' });
    const d = db();
    // Keep the current Instagram token and team logins: they're not in backups.
    const keepIg = d.meta?.instagram?.token;
    const keepUsers = d.users || [];
    for (const k of Object.keys(d)) delete d[k];
    Object.assign(d, data, { users: keepUsers });
    delete d.backupMeta;
    d.meta = { ...(d.meta || {}) };
    if (keepIg) d.meta.instagram = { ...(d.meta.instagram || {}), token: keepIg };
    save();
    res.json({ ok: true });
  });

  return r;
}

/* ----------------------------- backups ----------------------------- */

// Everything except secrets (Instagram token, password hashes).
function backupData() {
  const d = JSON.parse(JSON.stringify(db()));
  if (d.meta?.instagram) delete d.meta.instagram.token;
  d.users = (d.users || []).map((u) => ({ ...u, passwordHash: undefined, active: false }));
  return { ...d, backupMeta: { at: new Date().toISOString(), site: d.settings?.siteName || '' } };
}

const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP = 14;

function backupStatus() {
  const b = db().meta?.backup || {};
  return {
    lastAt: b.lastAt || '',
    lastError: b.lastError || '',
    where: [
      STORAGE === 'file' && 'server disk (last 14 days)',
      cloudinaryEnabled && 'Cloudinary (private files)',
      emailEnabled && 'email',
    ].filter(Boolean),
  };
}

export async function runBackup(force = false) {
  const d = db();
  d.meta = d.meta || {};
  const last = d.meta.backup?.lastAt;
  if (!force && last && Date.now() - Date.parse(last) < 23 * 3600 * 1000) return backupStatus();
  const json = JSON.stringify(backupData());
  const name = `backup-${today()}.json`;
  const errors = [];
  if (STORAGE === 'file') {
    try {
      await fs.promises.mkdir(BACKUP_DIR, { recursive: true });
      await fs.promises.writeFile(path.join(BACKUP_DIR, name), json);
      const old = (await fs.promises.readdir(BACKUP_DIR)).filter((f) => /^backup-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -KEEP);
      for (const f of old) await fs.promises.rm(path.join(BACKUP_DIR, f), { force: true });
    } catch (err) {
      errors.push(`disk: ${err.message}`);
    }
  }
  if (cloudinaryEnabled) {
    try {
      // One file per weekday: at most 7 kept, private (not publicly readable).
      const day = new Date().toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
      await cloudinaryUploadRaw(Buffer.from(json), `backup-${day}.json`);
    } catch (err) {
      errors.push(`cloudinary: ${err.message}`);
    }
  }
  // Emailed once a week (Mondays) or on request: attachments add up.
  if (emailEnabled && (force || new Date().getDay() === 1)) {
    try {
      await sendMail({ subject: `${d.settings?.siteName || 'Website'} backup ${today()}`, text: 'Backup of the website and studio data attached. Keep it somewhere safe: it contains client details.', attachments: [{ filename: name, content: json }] });
    } catch (err) {
      errors.push(`email: ${err.message}`);
    }
  }
  d.meta.backup = { lastAt: new Date().toISOString(), lastError: errors.join('; ') };
  save();
  if (errors.length) console.error('[backup]', errors.join('; '));
  return backupStatus();
}

export { addDays };
