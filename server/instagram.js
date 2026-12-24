// Instagram → wedding stories.
//
// Works with both official setups (Business or Creator accounts):
//  - "Instagram API with Instagram Login": tokens start with "IG", calls go to
//    graph.instagram.com/me, renewed here every week;
//  - "Unified login" / Facebook login: tokens start with "EAA", calls go to
//    graph.facebook.com/<instagram account id>, which is looked up once. The site polls the account's feed, and every new post becomes a
// story: the caption gives the names, place and text, the photos (all of a
// carousel) are copied into the media library, because Instagram's own image
// links expire.
//
// The access token comes from the admin panel (stored in the database, never
// sent back to the browser) or from INSTAGRAM_ACCESS_TOKEN. Long-lived tokens
// last 60 days; this module renews them weekly.
import { db, save, refresh, newId, uniqueSlug, STORAGE } from './db.js';
import { photoFromBuffer, removePhotoFile, mapLimit } from './media.js';
import { cloudinaryEnabled } from './cloudinary.js';
import { photoAvailable, photoReachable, forgetAvailability } from './available.js';
import { planFill } from './autofill.js';
import { STORY_CATEGORIES } from '../src/shared/sections.js';

const GRAPH = (process.env.INSTAGRAM_GRAPH_URL || 'https://graph.instagram.com').replace(/\/+$/, '');
const FB_GRAPH = (process.env.INSTAGRAM_FB_GRAPH_URL || process.env.INSTAGRAM_GRAPH_URL || 'https://graph.facebook.com').replace(/\/+$/, '');
const API_VERSION = 'v22.0';
const isFacebookToken = (token) => /^EAA/.test(String(token || ''));
const SYNC_EVERY_MS = Math.max(5, Number(process.env.INSTAGRAM_SYNC_MINUTES) || 30) * 60 * 1000;
const REFRESH_AFTER_MS = 7 * 24 * 3600 * 1000;
const POSTS_PER_SYNC = 25;
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

export const DEFAULT_IG = { mode: 'all', hashtag: '#sketchstory', autoPublish: false, category: 'Wedding', autoFill: false };

// Post fields read from the Graph API. like_count / comments_count come with
// Business and Creator accounts (both the Instagram-login and the Facebook /
// unified-login APIs); they are simply missing when the owner hides likes.
const MEDIA_FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{id,media_type,media_url,thumbnail_url}';
const STATS_FIELDS = 'id,like_count,comments_count';
const countOf = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);

// The database survives restarts (Redis) but the server's own disk does not:
// photos saved there would turn into broken images after the next restart.
// PERSISTENT_UPLOADS=1 says the upload folder is on a persistent disk.
export const ephemeralPhotoStorage = () =>
  STORAGE === 'redis' && !cloudinaryEnabled && !process.env.BLOB_READ_WRITE_TOKEN && !/^(1|true|yes)$/i.test(process.env.PERSISTENT_UPLOADS || '');
const STORAGE_ERROR =
  "Photo storage isn't set up: imported photos would be saved on the server's temporary disk and disappear at the next restart. Add CLOUDINARY_URL (or BLOB_READ_WRITE_TOKEN) to the server's environment, then sync again.";

const ig = () => {
  const d = db();
  d.meta = d.meta || {};
  d.meta.instagram = { ...DEFAULT_IG, imported: {}, ...d.meta.instagram };
  return d.meta.instagram;
};
const tokenOf = (s) => s.token || process.env.INSTAGRAM_ACCESS_TOKEN || '';

/* ----------------------------- Graph API ----------------------------- */

async function graph(pathname, params, host = GRAPH) {
  const url = new URL(pathname.startsWith('http') ? pathname : `${host}${pathname}`);
  for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, v);
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const msg = data?.error?.message || `Instagram request failed (${res.status})`;
    const err = new Error(data?.error?.code === 190 ? `Instagram token is invalid or expired: ${msg}` : msg);
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

export const fetchProfile = (token) => graph(`/${API_VERSION}/me`, { fields: 'user_id,username', access_token: token });

// Which Instagram account a token reads: { id, username }.
async function resolveAccount(token) {
  if (!isFacebookToken(token)) {
    const p = await fetchProfile(token);
    return { id: p.user_id || p.id || 'me', username: p.username || '' };
  }
  const fb = (path, params) => graph(`/${API_VERSION}${path}`, { ...params, access_token: token }, FB_GRAPH);
  // Unified login: the Instagram accounts granted to the token.
  const errors = [];
  try {
    const out = await fb('/me/assigned_instagram_accounts', { fields: 'id,username' });
    const a = out.data?.[0];
    if (a?.id) return { id: a.id, username: a.username || '' };
  } catch (err) {
    if (err.code === 190) throw err;
    errors.push(err.message);
  }
  // Facebook login: an Instagram account linked to one of the user's Pages.
  try {
    const out = await fb('/me/accounts', { fields: 'name,instagram_business_account{id,username}' });
    const page = out.data?.find((p) => p.instagram_business_account?.id);
    if (page) return { id: page.instagram_business_account.id, username: page.instagram_business_account.username || '' };
  } catch (err) {
    if (err.code === 190) throw err;
    errors.push(err.message);
  }
  throw new Error(`This token works, but no Instagram account is attached to it. When you generate it, choose the Instagram account (Business or Creator) and allow access to it${errors.length ? ` (Meta said: ${errors[0]})` : ''}.`);
}

// First page of the account's posts (newest first).
async function mediaPage(token, s, fields, limit) {
  if (isFacebookToken(token)) {
    if (!s.igUserId) {
      const a = await resolveAccount(token);
      s.igUserId = a.id;
      if (!s.username) s.username = a.username;
    }
    return graph(`/${API_VERSION}/${s.igUserId}/media`, { fields, limit: String(limit), access_token: token }, FB_GRAPH);
  }
  return graph(`/${API_VERSION}/me/media`, { fields, limit: String(limit), access_token: token });
}

async function fetchRecent(token, s) {
  const data = await mediaPage(token, s, MEDIA_FIELDS, POSTS_PER_SYNC);
  return Array.isArray(data.data) ? data.data : [];
}

// Walk the account's posts page by page (100 a page, so a few requests cover
// years of posts) until `enough()` says stop or maxPages is reached.
async function walkMedia(token, s, fields, { maxPages = 10, enough = () => false } = {}) {
  const out = [];
  let data = await mediaPage(token, s, fields, 100);
  for (let page = 1; ; page++) {
    out.push(...(Array.isArray(data.data) ? data.data : []));
    const next = data.paging?.next;
    if (!next || page >= maxPages || enough(out)) break;
    data = await graph(next, {}, isFacebookToken(token) ? FB_GRAPH : GRAPH);
  }
  return out;
}

// One post with fresh (unexpired) image links.
const fetchMedia = (token, id) =>
  graph(`/${API_VERSION}/${encodeURIComponent(id)}`, { fields: MEDIA_FIELDS, access_token: token }, isFacebookToken(token) ? FB_GRAPH : GRAPH);

// Long-lived tokens can be renewed once they are a day old; each renewal
// gives another 60 days.
async function maybeRefreshToken(s) {
  // Facebook / unified-login tokens are not renewed this way (their lifetime is
  // set when they are generated); a new one is pasted when it runs out.
  if (!s.token || isFacebookToken(s.token)) return;
  const last = Date.parse(s.refreshedAt || s.connectedAt || 0);
  if (Date.now() - last < REFRESH_AFTER_MS) return;
  try {
    const out = await graph('/refresh_access_token', { grant_type: 'ig_refresh_token', access_token: s.token });
    if (out.access_token) {
      s.token = out.access_token;
      s.refreshedAt = new Date().toISOString();
      if (out.expires_in) s.expiresAt = new Date(Date.now() + out.expires_in * 1000).toISOString();
      await save();
    }
  } catch (err) {
    console.error('[instagram] token refresh failed:', err.message);
  }
}

/* ----------------------------- captions ----------------------------- */

const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu;
const MENTION = /(^|\s)@[\w.]+/g;
const EDGE = String.raw`(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|[\s|•·–—:,.-])+`;
const EDGE_SYMBOLS = new RegExp(`^${EDGE}|${EDGE}$`, 'gu');
const tidy = (line) => line.replace(HASHTAG, '$1').replace(MENTION, '$1').replace(EDGE_SYMBOLS, '').replace(/\s{2,}/g, ' ').trim();

export function parseCaption(caption = '') {
  const lines = String(caption).replace(/\r\n/g, '\n').split('\n');
  let location = '';
  const kept = [];
  for (const raw of lines) {
    // "📍 Kochi" / "Location: Kochi" lines give the place.
    const pin = raw.match(/^\s*(?:📍|location\s*[:-])\s*(.+)$/iu);
    if (pin && !location) {
      location = tidy(pin[1]);
      continue;
    }
    kept.push(raw);
  }
  // Drop hashtag-only lines and trailing hashtag blocks.
  const body = kept
    .map((l) => l.replace(HASHTAG, '$1').replace(/[ \t]+$/g, ''))
    .filter((l, i, arr) => l.trim() || (i > 0 && arr[i - 1].trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const firstLine = tidy(body.split('\n').find((l) => tidy(l)) || '');
  // "Anna & Rahul | Kochi" → names + place
  let couple = firstLine;
  const parts = firstLine.split(/\s+[|•·]\s+|\s+[–—]\s+/);
  if (parts.length > 1) {
    couple = parts[0].trim();
    if (!location) location = parts.slice(1).join(', ').trim();
  }
  if (couple.length > 70) couple = couple.slice(0, 67).replace(/\s+\S*$/, '') + '…';
  // The text: everything after the first line, or the whole caption if it is one line.
  const rest = body.split('\n').slice(1).join('\n').trim();
  const text = rest || (paragraphs.length > 1 ? paragraphs.slice(1).join('\n\n') : '');
  const flat = (text || body).replace(/\s+/g, ' ').trim();
  const excerpt = flat.length > 220 ? flat.slice(0, 217).replace(/\s+\S*$/, '') + '…' : flat;
  return { couple, location: location.slice(0, 200), body: text, excerpt };
}

const hasTag = (caption, tag) => {
  const t = String(tag || '').replace(/^#/, '').toLowerCase();
  if (!t) return true;
  return (String(caption || '').match(/#[\p{L}\p{N}_]+/gu) || []).some((h) => h.slice(1).toLowerCase() === t);
};

/* ----------------------------- photos ----------------------------- */

const MEDIA_HOSTS = ['cdninstagram.com', 'fbcdn.net'];
function allowedMediaUrl(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && !(process.env.INSTAGRAM_GRAPH_URL && url.host === new URL(GRAPH).host)) return false;
    if (process.env.INSTAGRAM_GRAPH_URL && url.host === new URL(GRAPH).host) return true;
    return MEDIA_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h));
  } catch {
    return false;
  }
}

async function importImage(url, alt, extra = {}) {
  if (!allowedMediaUrl(url)) throw new Error('unexpected image host');
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`image download failed (${res.status})`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error('image too large');
  const photo = await photoFromBuffer(buffer, 'instagram', { alt: alt.slice(0, 200), source: 'instagram', ...extra });
  db().photos.push(photo);
  return photo;
}

// The images of a post, in order: every item of a carousel, and the cover
// image (thumbnail_url) of videos and reels. Items without any image are
// left out. `index` is the item's place in the post.
const imagesOf = (m) => {
  const items = m.media_type === 'CAROUSEL_ALBUM' && m.children?.data?.length ? m.children.data : [m];
  return items
    .map((c, index) => ({ url: c.media_type === 'VIDEO' ? c.thumbnail_url : c.media_url, childId: c.id || '', index }))
    .filter((x) => x.url);
};

const statsOf = (m) => ({ likes: countOf(m.like_count), comments: countOf(m.comments_count) });

// Store a post's like / comment counts on its story and the story's photos.
function applyStats(story, m) {
  const { likes, comments } = statsOf(m);
  if (likes === null && comments === null) return false;
  story.instagram = { ...story.instagram, likes, comments, statsAt: new Date().toISOString() };
  const ids = new Set((story.gallery || []).map((g) => g.photoId));
  for (const p of db().photos) if (ids.has(p.id) && p.source === 'instagram') p.likes = likes;
  return true;
}

/* ----------------------------- sync ----------------------------- */

async function importPost(m, s) {
  const info = parseCaption(m.caption);
  const date = (m.timestamp || '').slice(0, 10);
  const couple = info.couple || `Instagram post ${date}`;
  const { likes } = statsOf(m);
  const images = imagesOf(m);
  // A few downloads at once (Instagram images are small, ~1080 px).
  const photos = (
    await mapLimit(images, 3, async (img) => {
      try {
        return await importImage(img.url, `${couple} ${img.index + 1}`.trim(), { likes, instagram: { mediaId: m.id, childId: img.childId, index: img.index } });
      } catch (err) {
        console.error('[instagram] photo skipped:', m.id, err.message);
        return null;
      }
    })
  ).filter(Boolean);
  if (!photos.length) throw new Error(images.length ? 'no photos could be downloaded' : `no image in this post (${m.media_type || 'unknown type'})`);
  const d = db();
  const now = new Date().toISOString();
  const story = {
    id: newId(),
    couple,
    title: '',
    slug: uniqueSlug(couple, d.stories),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    location: info.location,
    category: STORY_CATEGORIES.includes(s.category) ? s.category : 'Wedding',
    excerpt: info.excerpt,
    body: info.body,
    coverId: (photos.find((p) => p.orientation === 'portrait') || photos[0]).id,
    bannerId: (photos.find((p) => p.orientation === 'landscape') || photos[0]).id,
    gallery: photos.map((p) => ({ id: newId(), photoId: p.id, size: 'auto', align: 'center', fit: 'cover', focusX: 50, focusY: 50, caption: '' })),
    published: Boolean(s.autoPublish),
    instagram: { id: m.id, permalink: m.permalink || '', postedAt: m.timestamp || '', ...statsOf(m), statsAt: now },
    createdAt: now,
    updatedAt: now,
  };
  d.stories.push(story);
  return story;
}

// One Instagram job at a time (sync, repair, likes, fill): they all change
// the same stories and photos.
let queue = Promise.resolve();
function exclusive(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}
const fail = (message, status = 400) => Object.assign(new Error(message), { status, expose: true });
const storyById = (id) => db().stories.find((x) => x.id === id);

let syncing = null;

// Fetch the newest posts and turn the ones not seen before into stories.
export function syncInstagram() {
  if (syncing) return syncing;
  syncing = exclusive(async () => {
    await refresh();
    const s = ig();
    const token = tokenOf(s);
    if (!token) throw fail('Instagram is not connected yet.');
    await maybeRefreshToken(s);
    const created = [];
    let skipped = 0;
    let filled = null;
    try {
      const media = await fetchRecent(tokenOf(s), s);
      // Like counts of posts already imported come along for free.
      for (const m of media) {
        const story = typeof s.imported[m.id] === 'string' && storyById(s.imported[m.id]);
        if (story) applyStats(story, m);
      }
      const fresh = media.filter((m) => !s.imported[m.id]);
      if (fresh.length && ephemeralPhotoStorage()) throw fail(STORAGE_ERROR, 503);
      // Oldest first, so stories are created in posting order.
      for (const m of media.slice().reverse()) {
        if (s.imported[m.id]) continue;
        if (s.mode === 'hashtag' && !hasTag(m.caption, s.hashtag)) {
          skipped++;
          continue;
        }
        try {
          const story = await importPost(m, s);
          s.imported[m.id] = story.id;
          created.push({ id: story.id, couple: story.couple, published: story.published, photoCount: story.gallery.length });
        } catch (err) {
          console.error('[instagram] post skipped:', m.id, err.message);
        }
      }
      s.lastSync = new Date().toISOString();
      s.lastError = '';
    } catch (err) {
      s.lastError = err.message;
      s.lastSync = new Date().toISOString();
      await save();
      throw Object.assign(err, { status: err.status || 502, expose: true });
    }
    if (created.length && s.autoFill) filled = fillFromInstagramNow();
    await save();
    if (created.length) console.log(`[instagram] imported ${created.length} post(s)${filled ? '; homepage & portfolio refreshed' : ''}`);
    return { created, skipped, filled };
  }).finally(() => {
    syncing = null;
  });
  return syncing;
}

/* ----------------------------- likes ----------------------------- */

// Re-read like / comment counts of every imported post: the account's posts
// are listed 100 at a time (a handful of requests), not one request per post.
export function refreshInstagramStats() {
  return exclusive(async () => {
    await refresh();
    const s = ig();
    const token = tokenOf(s);
    if (!token) throw fail('Instagram is not connected yet.');
    const wanted = new Set(Object.keys(s.imported).filter((id) => typeof s.imported[id] === 'string' && storyById(s.imported[id])));
    if (!wanted.size) return { posts: 0, updated: 0, likesHidden: 0 };
    const media = await walkMedia(token, s, STATS_FIELDS, {
      maxPages: 20,
      enough: (list) => list.filter((m) => wanted.has(m.id)).length >= wanted.size,
    }).catch((err) => {
      throw Object.assign(err, { status: 502, expose: true });
    });
    const found = media.filter((m) => wanted.has(m.id)).length;
    let updated = 0;
    let likesHidden = 0;
    for (const m of media) {
      if (!wanted.has(m.id)) continue;
      if (countOf(m.like_count) === null) likesHidden++;
      if (applyStats(storyById(s.imported[m.id]), m)) updated++;
    }
    s.statsAt = new Date().toISOString();
    await save();
    return { posts: wanted.size, found, updated, likesHidden };
  });
}

/* ----------------------------- repair ----------------------------- */

// Swap one photo for another everywhere it is used.
function replacePhotoRefs(oldId, newId_) {
  const d = db();
  const swap = (x) => (x?.photoId === oldId ? { ...x, photoId: newId_ } : x);
  for (const key of Object.keys(d.sections)) d.sections[key] = d.sections[key].map(swap);
  for (const st of d.stories) {
    if (st.coverId === oldId) st.coverId = newId_;
    if (st.bannerId === oldId) st.bannerId = newId_;
    st.gallery = (st.gallery || []).map(swap);
  }
  for (const post of d.posts) {
    if (post.coverId === oldId) post.coverId = newId_;
    post.blocks = (post.blocks || []).map((b) => (b.type === 'image' ? { ...b, item: swap(b.item) } : b.type === 'gallery' ? { ...b, items: b.items.map(swap) } : b));
  }
}

// Remove references to photos that are gone (deleted records, or files that
// no longer exist), so pages and editors don't keep pointing at them.
function dropDeadRefs(dead) {
  const d = db();
  const ids = new Set(d.photos.map((p) => p.id));
  const bad = (id) => !id || !ids.has(id) || dead.has(id);
  let dropped = 0;
  const keep = (x) => {
    if (x && !bad(x.photoId)) return true;
    dropped++;
    return false;
  };
  for (const key of Object.keys(d.sections)) d.sections[key] = (d.sections[key] || []).filter(keep);
  for (const st of d.stories) {
    st.gallery = (st.gallery || []).filter(keep);
    const first = st.gallery[0]?.photoId || null;
    const shaped = (o) => st.gallery.map((g) => d.photos.find((p) => p.id === g.photoId)).find((p) => p?.orientation === o)?.id;
    if (st.coverId && bad(st.coverId)) st.coverId = st.instagram ? shaped('portrait') || first : first;
    if (st.bannerId && bad(st.bannerId)) st.bannerId = st.instagram ? shaped('landscape') || first : first;
  }
  for (const post of d.posts) {
    if (post.coverId && bad(post.coverId)) post.coverId = null;
    post.blocks = (post.blocks || [])
      .filter((b) => !(b.type === 'image' && bad(b.item?.photoId)))
      .map((b) => (b.type === 'gallery' ? { ...b, items: b.items.filter((x) => !bad(x.photoId)) } : b));
  }
  if (d.settings.logoId && bad(d.settings.logoId)) d.settings.logoId = '';
  return dropped;
}

// Fix broken images of imported stories: every photo whose file is gone is
// downloaded again from Instagram (fresh links, looked up by the post id) and
// put back in the same places; photos of posts that were deleted on Instagram
// are dropped. Safe to run again: healthy photos are left alone.
export function repairInstagramImages() {
  return exclusive(async () => {
    await refresh();
    forgetAvailability();
    const d = db();
    const s = ig();
    const token = tokenOf(s);
    const byId = new Map(d.photos.map((p) => [p.id, p]));
    const stories = d.stories.filter((st) => st.instagram?.id);
    // Which photos of imported stories are broken?
    const candidates = [...new Set(stories.flatMap((st) => [...(st.gallery || []).map((g) => g.photoId), st.coverId, st.bannerId]).filter(Boolean))];
    const checks = await mapLimit(candidates, 6, async (id) => [id, byId.has(id) && (await photoReachable(byId.get(id)))]);
    const broken = new Set(checks.filter(([, ok]) => !ok).map(([id]) => id));
    const out = { checked: candidates.length, broken: broken.size, redownloaded: 0, dropped: 0, unpublished: 0, failedPosts: [], otherMissing: 0 };
    if (broken.size && !token) throw fail('Connect Instagram first: broken photos are downloaded again from Instagram.');
    if (broken.size && ephemeralPhotoStorage()) throw fail(STORAGE_ERROR, 503);

    const dead = new Set();
    for (const st of stories) {
      const gallery = st.gallery || [];
      const bad = gallery.map((g, pos) => ({ g, pos })).filter(({ g }) => broken.has(g.photoId));
      if (!bad.length) continue;
      let m;
      try {
        m = await fetchMedia(token, st.instagram.id);
      } catch (err) {
        if (err.code === 190) throw Object.assign(err, { status: 502, expose: true });
        // Post deleted on Instagram (or no longer readable): drop its broken photos.
        console.error('[instagram] repair: post unavailable', st.instagram.id, err.message);
        out.failedPosts.push({ story: st.couple, reason: err.message });
        for (const { g } of bad) dead.add(g.photoId);
        continue;
      }
      applyStats(st, m);
      const images = imagesOf(m);
      await mapLimit(bad, 3, async ({ g, pos }) => {
        const old = byId.get(g.photoId);
        // The item it came from: stored since this version, else its place in the gallery
        // (imports keep the post's order).
        const want = old?.instagram?.index ?? pos;
        const img = images.find((x) => x.index === want) || (old?.instagram ? null : images[pos]);
        if (!img) {
          dead.add(g.photoId);
          return;
        }
        try {
          const fresh = await importImage(img.url, old?.alt || `${st.couple} ${img.index + 1}`, {
            likes: countOf(m.like_count),
            instagram: { mediaId: m.id, childId: img.childId, index: img.index },
          });
          replacePhotoRefs(g.photoId, fresh.id);
          if (old) {
            d.photos.splice(d.photos.indexOf(old), 1);
            removePhotoFile(old);
          }
          out.redownloaded++;
        } catch (err) {
          console.error('[instagram] repair: download failed', m.id, err.message);
          out.failedPosts.push({ story: st.couple, reason: err.message });
          dead.add(g.photoId);
        }
      });
    }
    // Cover / banner ids that point at broken photos outside the gallery.
    for (const id of broken) if (!dead.has(id) && d.photos.some((p) => p.id === id) && !d.stories.some((st) => st.gallery.some((g) => g.photoId === id))) dead.add(id);
    out.dropped = dropDeadRefs(dead);
    // Unrepairable photo records go too (their files are gone anyway).
    d.photos = d.photos.filter((p) => !(dead.has(p.id) && p.source === 'instagram'));
    for (const st of stories) {
      if (st.published && !(st.gallery || []).length) {
        st.published = false;
        out.unpublished++;
      }
    }
    // Other photos (uploads) whose files are gone can't be fetched again; report them.
    forgetAvailability();
    out.otherMissing = d.photos.filter((p) => p.source !== 'instagram' && !p.galleryId && !photoAvailable(p)).length;
    await save();
    return out;
  });
}

/* ----------------------------- homepage & portfolio ----------------------------- */

function fillFromInstagramNow() {
  const d = db();
  const plan = planFill(d, { isAvailable: photoAvailable });
  if (!plan.poolSize) return null;
  for (const [key, items] of Object.entries(plan.sections)) d.sections[key] = items;
  ig().filledAt = new Date().toISOString();
  return { summary: plan.summary, poolSize: plan.poolSize, likesKnown: plan.likesKnown };
}

// Replace the homepage picks and the portfolio with random most-liked
// Instagram photos that fit each slot.
export function fillFromInstagram() {
  return exclusive(async () => {
    await refresh();
    forgetAvailability();
    const out = fillFromInstagramNow();
    if (!out) throw fail('There are no imported Instagram photos to use yet. Sync Instagram first (or repair broken images).');
    await save();
    return out;
  });
}

// Mark the posts already on the account as seen, so only future posts are
// imported (used when connecting with "only new posts").
export async function markExistingAsSeen() {
  const s = ig();
  const media = await fetchRecent(tokenOf(s), s);
  for (const m of media) if (!s.imported[m.id]) s.imported[m.id] = 'skipped';
  await save();
  return media.length;
}

/* ----------------------------- admin view ----------------------------- */

export function instagramStatus() {
  const s = ig();
  const storyIds = new Set(db().stories.map((x) => x.id));
  const imported = Object.values(s.imported).filter((id) => storyIds.has(id)).length;
  return {
    connected: Boolean(tokenOf(s)),
    fromEnv: !s.token && Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
    username: s.username || '',
    connectedAt: s.connectedAt || '',
    expiresAt: s.expiresAt || '',
    lastSync: s.lastSync || '',
    lastError: s.lastError || '',
    imported,
    autoSync: !process.env.VERCEL,
    syncEveryMinutes: SYNC_EVERY_MS / 60000,
    mode: s.mode,
    hashtag: s.hashtag,
    autoPublish: s.autoPublish,
    category: s.category,
    autoFill: Boolean(s.autoFill),
    filledAt: s.filledAt || '',
    statsAt: s.statsAt || '',
    storageWarning: ephemeralPhotoStorage() ? STORAGE_ERROR : '',
  };
}

export async function connectInstagram(token) {
  token = String(token || '').trim().replace(/\s+/g, '');
  const account = await resolveAccount(token).catch((err) => {
    throw Object.assign(new Error(err.message), { status: 400, expose: true });
  });
  const s = ig();
  s.token = token;
  s.tokenKind = isFacebookToken(token) ? 'facebook' : 'instagram';
  s.igUserId = isFacebookToken(token) ? account.id : '';
  s.username = account.username || '';
  s.connectedAt = new Date().toISOString();
  s.refreshedAt = s.connectedAt;
  // Instagram-login tokens last 60 days and are renewed weekly; the lifetime of
  // unified-login tokens is chosen when generating them, so it isn't shown.
  s.expiresAt = isFacebookToken(token) ? '' : new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString();
  s.lastError = '';
  await save();
}

export function updateInstagramOptions(b) {
  const s = ig();
  if (b.mode === 'all' || b.mode === 'hashtag') s.mode = b.mode;
  if (typeof b.hashtag === 'string') {
    const tag = b.hashtag.trim().replace(/^#*/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 60);
    s.hashtag = tag ? `#${tag}` : DEFAULT_IG.hashtag;
  }
  if (typeof b.autoPublish === 'boolean') s.autoPublish = b.autoPublish;
  if (STORY_CATEGORIES.includes(b.category)) s.category = b.category;
  if (typeof b.autoFill === 'boolean') s.autoFill = b.autoFill;
  return save();
}

export function disconnectInstagram() {
  const s = ig();
  delete s.token;
  s.igUserId = '';
  s.username = '';
  s.expiresAt = '';
  s.lastError = '';
  return save();
}

// Background polling on always-on hosts (Render, a VPS, local dev).
export function startInstagramSync(ready) {
  if (process.env.VERCEL) return;
  const tick = async () => {
    try {
      await ready;
      await refresh();
      if (!tokenOf(ig())) return;
      await syncInstagram();
    } catch (err) {
      console.error('[instagram] sync failed:', err.message);
    }
  };
  setTimeout(tick, 15000).unref();
  setInterval(tick, SYNC_EVERY_MS).unref();
}
