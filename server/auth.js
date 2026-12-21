// Single-admin auth: credentials come from env vars, the session is an
// HMAC-signed token in an HttpOnly, SameSite=Strict cookie.
import crypto from 'node:crypto';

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

export function login(req, res) {
  const ip = req.ip;
  if (locked(ip)) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const { username, password } = req.body || {};
  const ok = safeEqual(username || '', ADMIN_USER) & safeEqual(password || '', ADMIN_PASSWORD);
  if (!ok) {
    fail(ip);
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  attempts.delete(ip);
  setCookie(res, sign({ u: ADMIN_USER, exp: Date.now() + MAX_AGE_S * 1000 }), MAX_AGE_S);
  res.json({ user: ADMIN_USER });
}

export function logout(_req, res) {
  setCookie(res, '', 0);
  res.json({ ok: true });
}

export function me(req, res) {
  const s = verify(readCookie(req, COOKIE));
  if (!s) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ user: s.u });
}

export function requireAdmin(req, res, next) {
  const s = verify(readCookie(req, COOKIE));
  if (!s) return res.status(401).json({ error: 'Not signed in.' });
  req.admin = s.u;
  next();
}
