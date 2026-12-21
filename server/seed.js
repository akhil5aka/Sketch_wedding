// First-run import: turns the site's existing hard-coded content (stories in
// public/Stories, images in src/assets) into editable database records.
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from 'image-size';
import { db, save, exists, newId, ROOT, UPLOAD_DIR } from './db.js';
import { orientationOf } from '../src/shared/sections.js';

export const DEFAULT_SETTINGS = {
  siteName: 'Sketch Wedding',
  tagline: 'Wedding Photography & Films',
  heroTitle: 'Capturing Love',
  heroSubtitle: 'Every story starts with a smile',
  introHeading: 'Capturing Timeless Wedding Moments',
  introText:
    "A wedding is a collection of priceless moments that deserve to be cherished forever. While life doesn't have a rewind button, wedding photography lets you relive your special day over and over again.\n\nAt Sketch Wedding, we capture the beauty, emotions and joy of your big day, preserving them as if they happened just yesterday.",
  servingLine: 'Kerala · Kochi · Bangalore · India · UK · Dubai: destination, candid & traditional wedding films',
  filmsTitle: 'Wedding Films',
  filmsText:
    'Passion and creativity drive everything we do. Our team crafts emotion-filled films that you will want to watch again and again.',
  aboutHeading: 'Our Story',
  aboutText:
    'At Sketch Wedding, we believe every love story is unique and deserves to be told in a way that reflects the personalities and emotions of the couple. Our journey began with a passion for storytelling through photography and videography.\n\n## What makes us unique\nOur approach is personal. We work closely with you to understand your story, preferences and style, so the final work is a true reflection of your love, from candid moments to posed portraits.\n\n## Our mission\nTo create stunning visual narratives that not only document your wedding day but also hold on to the emotions that came with it.',
  quote: 'We are not just photographers; we are storytellers, one frame at a time.',
  phone: '+91 98765 43210',
  whatsapp: '919876543210',
  email: 'info@sketchwedding.com',
  location: 'Kochi, Kerala, India',
  instagram: '',
  facebook: '',
  youtube: '',
  // SEO
  siteUrl: '',
  seoTitle: 'Sketch Wedding | Wedding Photographers in Kochi, Kerala',
  seoDescription:
    'Candid wedding photography and cinematic films in Kochi, Kerala. Destination weddings across India, Dubai and the UK. Check your date today.',
  seoKeywords:
    'wedding photography, wedding photographers in Kerala, wedding photographer Kochi, candid wedding photography, wedding films, destination wedding photographer, pre-wedding shoot, Kerala wedding videography',
  city: 'Kochi',
  region: 'Kerala',
  country: 'IN',
  areaServed: 'Kerala, Kochi, Bangalore, India, Dubai, UK',
  priceRange: '₹₹₹',
  // Business details used on quotations
  currency: 'INR',
  legalName: 'Sketch Wedding',
  gstin: '',
  businessAddress: 'Kochi, Kerala, India',
  defaultTaxRate: '18',
  bankDetails: '',
  quoteTerms:
    '50% advance to confirm the booking; balance before delivery.\nTravel and stay outside Kochi are charged separately.\nEdited photos are delivered within 30 days and films within 60 days of the event.',
};

export const SEED_VIDEOS = [{ youtubeId: 'sEjPczAi29I', title: 'Wedding Film', description: '', group: 'Cinematic Moments', featured: true, hero: false }];

function dims(file) {
  const { width, height } = imageSize(fs.readFileSync(file));
  return { width, height, ratio: +(width / height).toFixed(4), orientation: orientationOf(width / height) };
}

function addPhoto({ url, file, abs, alt }) {
  const photo = { id: newId(), url, file: file || null, alt: alt || '', ...dims(abs), createdAt: new Date().toISOString() };
  db().photos.push(photo);
  return photo;
}

function copyAsset(rel, alt) {
  const src = path.join(ROOT, 'src', 'assets', rel);
  if (!fs.existsSync(src)) return null;
  const name = 'seed-' + rel.replace(/[\\/]/g, '-');
  const dest = path.join(UPLOAD_DIR, name);
  fs.copyFileSync(src, dest);
  return addPhoto({ url: `/uploads/${name}`, file: name, abs: dest, alt });
}

const placement = (photo, extra = {}) => ({
  id: newId(),
  photoId: photo.id,
  size: photo.orientation === 'panorama' ? 'full' : 'auto',
  align: 'center',
  fit: 'cover',
  focusX: 50,
  focusY: 50,
  caption: '',
  ...extra,
});

const SEED_STORIES = [
  { slug: 'celine-steven', couple: 'Celine & Steven', date: '2025-07-12', location: 'Kochi, Kerala' },
  { slug: 'sanya-ashish', couple: 'Sanya & Ashish', date: '2025-06-15', location: 'Bangalore' },
  { slug: 'nidhi-vaibhav', couple: 'Nidhi & Vaibhav', date: '2025-06-05', location: 'Goa' },
];

export function seedIfEmpty() {
  if (exists()) return false;
  const d = db();
  d.settings = { ...DEFAULT_SETTINGS };

  // Stories from public/Stories/<slug>/
  for (const s of SEED_STORIES) {
    const dir = path.join(ROOT, 'public', 'Stories', s.slug);
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    const byName = {};
    for (const f of files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      byName[f] = addPhoto({ url: `/Stories/${s.slug}/${f}`, abs: path.join(dir, f), alt: s.couple });
    }
    const gallery = Object.entries(byName)
      .filter(([f]) => !/^(thumbnail|banner)\./.test(f))
      .map(([, p]) => placement(p));
    d.stories.push({
      id: newId(),
      slug: s.slug,
      couple: s.couple,
      title: `${s.couple}: A Celebration of Love`,
      date: s.date,
      location: s.location,
      category: 'Wedding',
      excerpt: `A heartfelt celebration of ${s.couple}, told through candid moments and timeless portraits.`,
      body: '',
      coverId: byName['thumbnail.jpeg']?.id || gallery[0]?.photoId || null,
      bannerId: byName['banner.jpeg']?.id || gallery[0]?.photoId || null,
      gallery,
      published: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  // Home page images from src/assets
  const hero = ['background/bg1.jpeg', 'background/bg3.jpeg', 'background/bg4.jpeg'].map((f) => copyAsset(f, 'Wedding moment')).filter(Boolean);
  const intro = ['sk1.jpeg', 'sk2.jpeg', 'sk3.jpeg'].map((f) => copyAsset(f, 'Wedding moment')).filter(Boolean);
  const banner = copyAsset('banners/banner1.jpeg', 'Wedding film still');
  const works = ['Works/work1.jpeg', 'Works/work3.jpeg', 'Works/work4.jpeg'].map((f) => copyAsset(f, 'Wedding work')).filter(Boolean);

  const messages = ['Every story starts with a smile', 'Moments that matter forever', 'Your love, our lens, eternal memories'];
  d.sections['home-hero'] = hero.map((p, i) => placement(p, { size: 'full', caption: messages[i] || '' }));
  d.sections['home-intro'] = intro.map((p) => placement(p));
  d.sections['home-banner'] = banner ? [placement(banner, { size: 'full' })] : [];
  const storyPicks = d.stories.flatMap((s) => s.gallery.slice(0, 3).map((g) => d.photos.find((p) => p.id === g.photoId)));
  d.sections['home-showcase'] = [...works, ...storyPicks].filter(Boolean).map((p) => placement(p));
  d.sections.portfolio = d.stories.flatMap((s) => s.gallery.slice(0, 8).map((g) => ({ ...g, id: newId() })));
  d.sections.about = intro.map((p) => placement(p));

  // A sample post so the blog isn't empty
  const cover = hero[0] || d.photos[0];
  const inline = intro[1] || d.photos[1];
  d.posts.push({
    id: newId(),
    slug: 'how-to-plan-your-wedding-photography-timeline',
    title: 'How to Plan Your Wedding Photography Timeline',
    excerpt: 'A simple, stress-free way to make sure every important moment of your day gets the light and time it deserves.',
    coverId: cover?.id || null,
    tags: ['Tips', 'Planning'],
    blocks: [
      { id: newId(), type: 'paragraph', text: 'Your wedding day moves fast. A thoughtful photography timeline means you can be present with your people while we quietly make sure nothing is missed.' },
      { id: newId(), type: 'heading', text: 'Start with the golden hour' },
      { id: newId(), type: 'paragraph', text: "Find out when the sun sets on your date and plan couple portraits for the hour before. Soft, warm light flatters everyone and needs very little time: twenty minutes is often enough." },
      ...(inline ? [{ id: newId(), type: 'image', item: placement(inline, { size: 'medium', align: 'center', caption: 'Soft evening light, twenty minutes before sunset.' }) }] : []),
      { id: newId(), type: 'quote', text: 'The best photographs happen when you forget the camera is there.', cite: 'Sketch Wedding' },
      { id: newId(), type: 'heading', text: 'Leave room to breathe' },
      { id: newId(), type: 'paragraph', text: 'Add fifteen-minute buffers between key events. Rituals run long, relatives arrive late, and the most honest moments often happen in those in-between spaces.' },
    ],
    published: true,
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  d.videos = SEED_VIDEOS.map((v) => ({ id: newId(), ...v, createdAt: new Date().toISOString() }));
  d.meta = { videosMigrated: true };

  save();
  console.log(`[seed] Imported ${d.photos.length} photos, ${d.stories.length} stories and 1 sample post.`);
  return true;
}
