// Tiny JSON datastore. Everything lives in memory as one document and is
// persisted after each change:
//  - locally: to server/data/db.json (atomic temp file + rename)
//  - on Vercel: to Upstash Redis (set KV_REST_API_URL/TOKEN or
//    UPSTASH_REDIS_REST_URL/TOKEN). A version counter lets every serverless
//    instance notice changes made by another one.
// Plenty for a single-admin studio site.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Where the database file, uploads, originals and backups live. DATA_DIR wins;
// else a persistent volume: PERSISTENT_DIR (any host, e.g. a Render Disk at
// /var/data or a Fly volume) or the Railway Volume this service has mounted.
const env = (k) => String(process.env[k] || '').trim();
export const VOLUME_DIR = env('PERSISTENT_DIR') || env('RAILWAY_VOLUME_MOUNT_PATH');
export const DATA_DIR_FROM = env('DATA_DIR') ? 'DATA_DIR' : env('PERSISTENT_DIR') ? 'PERSISTENT_DIR' : env('RAILWAY_VOLUME_MOUNT_PATH') ? 'RAILWAY_VOLUME_MOUNT_PATH' : 'default';
export const DATA_DIR = path.resolve(env('DATA_DIR') || VOLUME_DIR || path.join(ROOT, 'server', 'data'));
export const UPLOAD_DIR = path.resolve(env('UPLOAD_DIR') || path.join(DATA_DIR, 'uploads'));
const DB_FILE = path.join(DATA_DIR, 'db.json');

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const STORAGE = REDIS_URL && REDIS_TOKEN ? 'redis' : 'file';
const KEY = process.env.DB_KEY || 'sketch-wedding:db';

let redis = null;
if (STORAGE === 'redis') {
  const { Redis } = await import('@upstash/redis');
  redis = new Redis({ url: REDIS_URL, token: REDIS_TOKEN, automaticDeserialization: false });
} else if (process.env.VERCEL) {
  throw new Error('No database connected. Add Upstash Redis to this Vercel project (Storage tab) so KV_REST_API_URL and KV_REST_API_TOKEN are set, then redeploy.');
} else {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const EMPTY = () => ({
  settings: {},
  photos: [],
  sections: {},
  stories: [],
  posts: [],
  enquiries: [],
  videos: [],
  // Studio ERP
  bookings: [],
  tasks: [],
  quotes: [],
  transactions: [],
  events: [],
  // Client-facing
  galleries: [],
  reviews: [],
  packages: [],
  locations: [],
  claims: [],
  notifications: [],
  users: [],
  meta: {},
});

let state = null;
let version = -1;

export async function exists() {
  if (STORAGE === 'redis') return (await redis.exists(KEY)) === 1;
  return fs.existsSync(DB_FILE);
}

// Make sure the in-memory copy is current. Cheap when nothing changed.
export async function refresh() {
  if (STORAGE === 'file') {
    if (!state) state = fs.existsSync(DB_FILE) ? { ...EMPTY(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) } : EMPTY();
    return state;
  }
  // A single always-on server (Render, a VPS) is the only writer, so its copy
  // is always current; only serverless instances need to check for changes.
  if (state && !process.env.VERCEL) return state;
  const v = Number((await redis.get(KEY + ':v')) || 0);
  if (!state || v !== version) {
    const raw = await redis.get(KEY);
    state = { ...EMPTY(), ...(raw ? JSON.parse(raw) : {}) };
    version = v;
  }
  return state;
}

export function db() {
  if (!state) throw new Error('db() used before refresh()');
  return state;
}

let writing = Promise.resolve();
export function save() {
  const snapshot = JSON.stringify(state);
  writing = writing.then(async () => {
    if (STORAGE === 'redis') {
      await redis.set(KEY, snapshot);
      version = await redis.incr(KEY + ':v');
      return;
    }
    const tmp = DB_FILE + '.' + process.pid + '.tmp';
    await fs.promises.writeFile(tmp, snapshot);
    await fs.promises.rename(tmp, DB_FILE);
  });
  return writing;
}

// Resolves once every pending write has been stored.
export const flush = () => writing;

export const newId = () => crypto.randomUUID();

export function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'untitled'
  );
}

export function uniqueSlug(base, list, selfId) {
  let slug = slugify(base);
  let n = 2;
  const taken = (s) => list.some((x) => x.slug === s && x.id !== selfId);
  const root = slug;
  while (taken(slug)) slug = `${root}-${n++}`;
  return slug;
}
