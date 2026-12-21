// Tiny JSON-file datastore. Everything lives in memory and is written to disk
// atomically (temp file + rename) after each change. Plenty for a single-admin
// portfolio site; swap for a real database if traffic grows.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'server', 'data'));
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(DATA_DIR, 'uploads'));
const DB_FILE = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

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
  meta: {},
});

let state = null;

export function exists() {
  return fs.existsSync(DB_FILE);
}

export function load() {
  state = exists() ? { ...EMPTY(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) } : EMPTY();
  return state;
}

export function db() {
  if (!state) load();
  return state;
}

let writing = Promise.resolve();
export function save() {
  const snapshot = JSON.stringify(state, null, 2);
  writing = writing.then(async () => {
    const tmp = DB_FILE + '.' + process.pid + '.tmp';
    await fs.promises.writeFile(tmp, snapshot);
    await fs.promises.rename(tmp, DB_FILE);
  });
  return writing;
}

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
