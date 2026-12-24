// "Fill homepage & portfolio from Instagram": picks imported Instagram photos
// at random (likes are ignored), matching each home-page slot's shape. The
// hero and films banner always get a fresh random set: wide Instagram photos
// and the studio's other wide photos in one random pool, then portraits cropped into the
// same fixed full-screen box (fit 'cover', focus on the upper third).
// planFill() is pure (works on a database object and returns the new
// sections plus a summary); the caller stores the result.
import { newId } from './db.js';
import { SECTIONS, suggestedSize, orientationOf } from '../src/shared/sections.js';

const PER_POST = 6; // photos of one post that go first, so no single carousel takes over

const WIDE = new Set(['landscape', 'panorama']);
const shapeOf = (p) => p.orientation || orientationOf(p.ratio || p.width / p.height);
const isWide = (p) => WIDE.has(shapeOf(p));
const CROP_FOCUS_Y = 38; // portraits in a wide box: faces sit around the upper third

// Photo sources for a slot, best first. For the wide hero / banner every wide
// photo (Instagram or the studio's own uploads, story and seed images) is in
// one random pool, so no photo is in every set; for the other slots Instagram
// photos come first (the button says "from Instagram").
const wideName = (p) => (p.source === 'instagram' ? 'wide Instagram photos' : 'wide site photos');
const wideTiers = ({ top, rest, site }) => [
  { name: wideName, list: [...new Set([...top, ...rest, ...site])].filter(isWide) },
  // Still short: portrait / square photos cropped into the same fixed box.
  { name: 'cropped Instagram portraits', list: top.filter((p) => !isWide(p)), cropped: true },
  { name: 'cropped Instagram portraits', list: rest.filter((p) => !isWide(p)), cropped: true },
  { name: 'cropped site photos', list: site.filter((p) => !isWide(p)), cropped: true },
];

// What each slot needs, and how many photos it gets when it is empty now.
// Every click replaces the slot with a fresh random set of the same count.
export const FILL_SLOTS = [
  { key: 'home-hero', shape: 'landscape', count: [3, 5], tiers: wideTiers, mixOrder: true, keepCaptions: true },
  { key: 'home-banner', shape: 'landscape', count: [1, 1], tiers: wideTiers },
  {
    key: 'home-intro', shape: 'portrait', count: [3, 3],
    tiers: ({ top, rest, site }) => [
      { name: 'Instagram photos', list: top.filter((p) => shapeOf(p) === 'portrait') },
      { name: 'Instagram photos', list: rest.filter((p) => shapeOf(p) === 'portrait') },
      { name: 'site photos', list: site.filter((p) => shapeOf(p) === 'portrait') },
    ],
  },
  {
    key: 'home-showcase', shape: 'any', count: [12, 16],
    tiers: ({ top, rest, site }) => [
      { name: 'Instagram photos', list: top },
      { name: 'Instagram photos', list: rest },
      { name: 'site photos', list: site },
    ],
  },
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

// The studio's other photos that can be shown on the site: media-library
// uploads, story photos, /Stories and /seed images. Never client-gallery photos.
export function sitePool(d, isAvailable = () => true) {
  return d.photos.filter((p) => p.source !== 'instagram' && !p.galleryId && p.url && p.width && p.height && isAvailable(p));
}

// Focus points the owner already set for a photo in any section (not the 50/50 default).
function storedFocus(d) {
  const out = new Map();
  for (const items of Object.values(d.sections || {})) {
    for (const x of items || []) {
      if (!x?.photoId || out.has(x.photoId)) continue;
      const fx = Number(x.focusX ?? 50), fy = Number(x.focusY ?? 50);
      if (Number.isFinite(fx) && Number.isFinite(fy) && (fx !== 50 || fy !== 50)) out.set(x.photoId, { focusX: fx, focusY: fy });
    }
  }
  return out;
}

export function planFill(d, { isAvailable, rng = Math.random } = {}) {
  const ok = isAvailable || (() => true);
  // Random order, not by likes: every click gives a fresh mix.
  const ranked = shuffle(instagramPool(d, ok), rng);
  const likesKnown = ranked.some((x) => x.likes !== null);
  // Up to PER_POST photos of each post first; the rest only make up numbers.
  const perPost = new Map();
  const top = [];
  for (const x of ranked) {
    const n = perPost.get(x.post) || 0;
    if (n >= PER_POST) continue;
    perPost.set(x.post, n + 1);
    top.push(x.photo);
  }
  const all = ranked.map((x) => x.photo);
  const rest = all.filter((p) => !top.includes(p));
  const site = sitePool(d, ok);
  const focus = storedFocus(d);
  const sections = {};
  const summary = [];
  if (!top.length) return { sections, summary, poolSize: 0, likesKnown };

  const used = new Set();
  for (const slot of FILL_SLOTS) {
    const def = SECTIONS[slot.key];
    // Same number of photos as now (a broken one still counts), within the slot's limits.
    const current = d.sections[slot.key] || [];
    const want = clamp(current.length || slot.count[1], slot.count[0], Math.min(slot.count[1], def.max));
    // Each tier is shuffled on its own and only used when the ones before it run out.
    const tiers = slot.tiers({ top, rest, site });
    const picks = [];
    for (const tier of tiers) {
      if (picks.length >= want) break;
      const list = shuffle(tier.list.filter((p) => !used.has(p.id)), rng).slice(0, want - picks.length);
      for (const p of list) {
        used.add(p.id);
        picks.push({ p, tier: typeof tier.name === 'function' ? tier.name(p) : tier.name, cropped: Boolean(tier.cropped) });
      }
    }
    if (!picks.length) {
      summary.push({ section: slot.key, label: def.label, added: 0, kept: current.length, note: `no ${slot.shape} photos available, left as it was` });
      continue;
    }
    // Hero / banner: the Instagram wide photos would otherwise always be slide 1.
    const ordered = slot.mixOrder ? shuffle(picks, rng) : picks;
    sections[slot.key] = ordered.map(({ p, cropped }, i) => {
      const it = placement(p);
      // Photos cropped into a wide box: keep the upper third (faces) in frame,
      // unless a focus point was already set for this photo somewhere.
      const f = focus.get(p.id) || (cropped ? { focusX: 50, focusY: CROP_FOCUS_Y } : null);
      if (f) Object.assign(it, f);
      // Slide captions are the owner's taglines: keep them on the same slide position.
      if (slot.keepCaptions && current[i]?.caption) it.caption = current[i].caption;
      return it;
    });
    const counts = new Map();
    for (const x of picks) counts.set(x.tier, (counts.get(x.tier) || 0) + 1);
    const mixed = counts.size > 1 || !picks.every((x) => x.tier === tiers[0].name);
    const parts = [...counts].map(([name, n]) => `${n} ${n === 1 ? name.replace(/s$/, '') : name}`);
    const short = picks.length < want ? `; only ${picks.length} of ${want} found` : '';
    summary.push({ section: slot.key, label: def.label, added: picks.length, kept: 0, note: slot.tiers === wideTiers || mixed || short ? `${picks.length} random: ${parts.join(', ')}${short}` : '' });
  }

  // Portfolio: a random mix of Instagram photos (homepage picks allowed).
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
