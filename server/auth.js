// Admin auth. The owner's credentials come from env vars; team members
// (managers, editors, shooters) are stored in the database with scrypt
// password hashes. The session is an HMAC-signed token in an HttpOnly,
// SameSite=Strict cookie.
import crypto from 'node:crypto';
import { db } from './db.js';

const PROD = process.env.NODE_ENV === 'production';
const COOKIE = 'sw_session';
const MAX_AGE_S = 60 * 60 * 12; // 12 hours

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  if (PROD) {
    console.error('ADMIN_PASSWORD must be set in production. Refusing to start.');
    process.exit(1);
  }
  ADMIN_PASSWORD = 'changeme';
  console.warn('[auth] ADMIN_PASSWORD not set: using the development password "changeme".');
}

let SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] SESSION_SECRET not set: generated a random one (admins are logged out on restart).');
}

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (!safeEqual(mac, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setCookie(res, value, maxAge) {
  const attrs = [`${COOKIE}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`];
  if (PROD) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

// Brute-force protection: 5 failures per IP locks login for 10 minutes.
const attempts = new Map();
function locked(ip) {
  const a = attempts.get(ip);
  return a && a.until > Date.now();
}
function fail(ip) {
  const a = attempts.get(ip) || { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= 5) {
    a.until = Date.now() + 10 * 60 * 1000;
    a.count = 0;
  }
  attempts.set(ip, a);
}

// scrypt hash as "salt:hash" (hex)
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(String(password), salt, 64).toString('hex')}`;
}
function checkPassword(password, stored) {
  const [salt, hex] = String(stored || '').split(':');
  if (!salt || !hex) return false;
  const a = crypto.scryptSync(String(password), salt, 64);
  const b = Buffer.from(hex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const findUser = (username) => (db().users || []).find((x) => x.active !== false && x.username === String(username || '').trim().toLowerCase());

// Who is signed in: the owner, or a team member who still exists and is active.
function current(req) {
  const s = verify(readCookie(req, COOKIE));
  if (!s) return null;
  if (!s.id) return { username: s.u, name: s.u, role: 'owner' };
  const u = (db().users || []).find((x) => x.id === s.id && x.active !== false);
  if (!u || (u.sessionVersion || 0) !== (s.v || 0)) return null;
  return { username: u.username, name: u.name || u.username, role: u.role, id: u.id };
}

export function login(req, res) {
  const ip = req.ip;
  if (locked(ip)) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const { username, password } = req.body || {};
  const owner = safeEqual(username || '', ADMIN_USER) & safeEqual(password || '', ADMIN_PASSWORD);
  const member = !owner && findUser(username);
  if (!owner && !(member && checkPassword(password || '', member.passwordHash))) {
    fail(ip);
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  attempts.delete(ip);
  const payload = owner ? { u: ADMIN_USER } : { u: member.username, id: member.id, v: member.sessionVersion || 0 };
  setCookie(res, sign({ ...payload, exp: Date.now() + MAX_AGE_S * 1000 }), MAX_AGE_S);
  res.json(owner ? { user: ADMIN_USER, name: ADMIN_USER, role: 'owner' } : { user: member.username, name: member.name || member.username, role: member.role });
}

export const verifyPassword = checkPassword;

export function logout(_req, res) {
  setCookie(res, '', 0);
  res.json({ ok: true });
}

export function me(req, res) {
  const u = current(req);
  if (!u) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ user: u.username, name: u.name, role: u.role });
}

export function requireAdmin(req, res, next) {
  const u = current(req);
  if (!u) return res.status(401).json({ error: 'Not signed in.' });
  req.user = u;
  req.admin = u.username;
  next();
}

export const ownerName = () => ADMIN_USER;

// Short-lived signed keys for client pages (e.g. an unlocked gallery).
export const signKey = (payload, ttlS) => sign({ ...payload, exp: Date.now() + ttlS * 1000 });
export const verifyKey = (key) => verify(key);
