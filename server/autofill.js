// "Fill homepage & portfolio from Instagram": picks the most-liked imported
// Instagram photos at random, matching each home-page slot's shape.
// planFill() is pure (works on a database object and returns the new
// sections plus a summary); the caller stores the result.
import { newId } from './db.js';
import { SECTIONS, suggestedSize } from '../src/shared/sections.js';

const POOL_SIZE = 60; // the top photos by likes that picks are drawn from
const PER_POST = 6; // at most this many photos of one post in that pool

const WIDE = new Set(['landscape', 'panorama']);
// What each slot needs, and how many photos it gets when it is empty now.
export const FILL_SLOTS = [
  { key: 'home-hero', fits: (p) => WIDE.has(p.orientation), shape: 'landscape', count: [3, 5], keepOld: true },
  { key: 'home-banner', fits: (p) => WIDE.has(p.orientation), shape: 'landscape', count: [1, 1], keepOld: true },
  { key: 'home-intro', fits: (p) => p.orientation === 'portrait', shape: 'portrait', count: [3, 3] },
  { key: 'home-showcase', fits: () => true, shape: 'any', count: [12, 16] },
];

function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const placement = (p, size = 'auto') => ({ id: newId(), photoId: p.id, size, align: 'center', fit: 'cover', focusX: 50, focusY: 50, caption: '' });
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// Imported Instagram photos that can be shown, best first: likes (when known),
// then the newest post.
export function instagramPool(d, isAvailable = () => true) {
  const storyOf = new Map();
  for (const s of d.stories) if (s.instagram) for (const g of s.gallery || []) storyOf.set(g.photoId, s);
  const out = [];
  for (const p of d.photos) {
    if (p.source !== 'instagram' || p.galleryId || !p.width || !p.height || !isAvailable(p)) continue;
    const s = storyOf.get(p.id);
    const likes = Number.isFinite(p.likes) ? p.likes : Number.isFinite(s?.instagram?.likes) ? s.instagram.likes : null;
    out.push({ photo: p, likes, postedAt: s?.instagram?.postedAt || p.createdAt || '', post: s?.instagram?.id || s?.id || p.id });
  }
  out.sort((a, b) => (b.likes ?? -1) - (a.likes ?? -1) || String(b.postedAt).localeCompare(String(a.postedAt)));
  return out;
}

export function planFill(d, { isAvailable, rng = Math.random } = {}) {
  const ranked = instagramPool(d, isAvailable);
  const likesKnown = ranked.some((x) => x.likes !== null);
  // The top of the list, with no single carousel taking over.
  const perPost = new Map();
  const top = [];
  for (const x of ranked) {
    if (top.length >= POOL_SIZE) break;
    const n = perPost.get(x.post) || 0;
    if (n >= PER_POST) continue;
    perPost.set(x.post, n + 1);
    top.push(x.photo);
  }
  const all = ranked.map((x) => x.photo);
  const sections = {};
  const summary = [];
  if (!top.length) return { sections, summary, poolSize: 0, likesKnown };

  const used = new Set();
  for (const slot of FILL_SLOTS) {
    const def = SECTIONS[slot.key];
    const current = (d.sections[slot.key] || []).filter((x) => {
      const p = d.photos.find((ph) => ph.id === x.photoId);
      return p && (!isAvailable || isAvailable(p));
    });
    const want = clamp(current.length || slot.count[1], slot.count[0], Math.min(slot.count[1], def.max));
    // From the most-liked pool first, then any Instagram photo of the right shape.
    const pick = (list) => shuffle(list.filter((p) => slot.fits(p) && !used.has(p.id)), rng);
    let picks = pick(top).slice(0, want);
    if (picks.length < want) picks = picks.concat(pick(all.filter((p) => !top.includes(p))).slice(0, want - picks.length));
    for (const p of picks) used.add(p.id);
    let items = picks.map((p) => placement(p));
    let kept = 0;
    // Hero / banner need wide photos, which are rare on Instagram: keep the
    // current ones to make up the count rather than crop portraits.
    if (slot.keepOld && items.length < want) {
      const old = current.filter((x) => !items.some((i) => i.photoId === x.photoId)).slice(0, want - items.length);
      kept = old.length;
      items = items.concat(old);
    }
    if (!picks.length) {
      summary.push({ section: slot.key, label: def.label, added: 0, kept: current.length, note: `no ${slot.shape} Instagram photos, left as it was` });
      continue;
    }
    sections[slot.key] = items;
    summary.push({ section: slot.key, label: def.label, added: picks.length, kept, note: kept ? `only ${picks.length} ${slot.shape} Instagram photo${picks.length === 1 ? '' : 's'}; kept ${kept} current` : '' });
  }

  // Portfolio: a random mix of the most-liked photos (homepage picks allowed).
  const currentPortfolio = (d.sections.portfolio || []).length;
  const wantPortfolio = clamp(currentPortfolio || 30, 24, 36);
  const portfolio = shuffle(top, rng).slice(0, wantPortfolio);
  if (portfolio.length < wantPortfolio) {
    portfolio.push(...shuffle(all.filter((p) => !top.includes(p)), rng).slice(0, wantPortfolio - portfolio.length));
  }
  sections.portfolio = portfolio.map((p) => placement(p, suggestedSize(p.ratio || p.width / p.height)));
  summary.push({ section: 'portfolio', label: SECTIONS.portfolio.label, added: portfolio.length, kept: 0, note: '' });

  return { sections, summary, poolSize: top.length, likesKnown };
}
