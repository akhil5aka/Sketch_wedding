// Search-engine & social-preview metadata for every public URL, built from the
// same data the site shows: titles, descriptions, Open Graph / Twitter tags,
// canonical URLs, JSON-LD structured data, a crawlable HTML snapshot,
// sitemap.xml and robots.txt.
import { db } from './db.js';
import { DEFAULT_SETTINGS } from './seed.js';
import { esc, jsonLd } from './html.js';
import { publicLocations, publicReviews, packageOut } from './extras.js';

const settings = () => ({ ...DEFAULT_SETTINGS, ...db().settings });
const photo = (id) => db().photos.find((p) => p.id === id);
const clip = (s, n = 160) => {
  const t = String(s || '').replace(/\s+/g, ' ').replace(/(^|\n)## /g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t;
};
const byDateDesc = (a, b) => String(b).localeCompare(String(a));
const publishedStories = () => db().stories.filter((s) => s.published).sort((a, b) => byDateDesc(a.date, b.date));
const publishedPosts = () => db().posts.filter((p) => p.published).sort((a, b) => byDateDesc(a.publishedAt, b.publishedAt));
const ytThumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
// Photo URLs are site-relative, or absolute when stored on Cloudinary.
const abs = (origin, url) => (/^https?:\/\//.test(url) ? url : origin + url);

export function originFor(req) {
  const fromSettings = settings().siteUrl.replace(/\/+$/, '');
  // In development the Vite server (port 5173) forwards requests here; use the
  // address the visitor actually sees.
  const devHost = process.env.NODE_ENV !== 'production' && req.get('x-forwarded-host');
  return fromSettings || `${req.protocol}://${devHost || req.get('host')}`;
}

function business(s, origin) {
  const hero = db().sections['home-hero']?.[0];
  const img = hero && photo(hero.photoId);
  const sameAs = [s.instagram, s.facebook, s.youtube].filter(Boolean);
  return {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'ProfessionalService'],
    '@id': `${origin}/#business`,
    name: s.siteName,
    description: s.seoDescription,
    url: origin + '/',
    ...(img ? { image: abs(origin, img.url) } : {}),
    ...(s.phone ? { telephone: s.phone } : {}),
    ...(s.email ? { email: s.email } : {}),
    ...(s.priceRange ? { priceRange: s.priceRange } : {}),
    address: { '@type': 'PostalAddress', addressLocality: s.city, addressRegion: s.region, addressCountry: s.country },
    areaServed: s.areaServed.split(',').map((a) => a.trim()).filter(Boolean),
    knowsAbout: ['Wedding photography', 'Wedding films', 'Candid photography', 'Destination weddings', 'Pre-wedding shoots'],
    ...(sameAs.length ? { sameAs } : {}),
  };
}

const breadcrumb = (origin, items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: origin + path })),
});

const videoLd = (v) => ({
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: v.title || 'Wedding film',
  description: v.description || v.title || 'Wedding film',
  thumbnailUrl: [ytThumb(v.youtubeId)],
  embedUrl: `https://www.youtube.com/embed/${v.youtubeId}`,
  contentUrl: `https://www.youtube.com/watch?v=${v.youtubeId}`,
  ...(v.uploadDate ? { uploadDate: v.uploadDate } : {}),
});

// Minimal semantic HTML for crawlers and link previews that do not run JS.
function snapshot(s, { h1, intro, links = [], sections = [] }) {
  const nav = [['/', 'Home'], ['/stories', 'Wedding Stories'], ['/portfolio', 'Portfolio'], ['/films', 'Wedding Films'], ['/packages', 'Packages'], ['/reviews', 'Reviews'], ['/blog', 'Blog'], ['/about', 'About'], ['/contact', 'Contact']];
  return [
    `<header><a href="/">${esc(s.siteName)}</a><nav>${nav.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join(' ')}</nav></header>`,
    `<main><h1>${esc(h1)}</h1>`,
    intro ? `<p>${esc(intro)}</p>` : '',
    ...sections.map(([h, p]) => `${h ? `<h2>${esc(h)}</h2>` : ''}${p ? `<p>${esc(p)}</p>` : ''}`),
    links.length ? `<ul>${links.map(([href, label]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join('')}</ul>` : '',
    publicLocations().length ? `<nav><h2>Wedding photographer in</h2>${publicLocations().map((l) => `<a href="/wedding-photographer/${esc(l.slug)}">${esc(l.name)}</a>`).join(' ')}</nav>` : '',
    `</main><footer><p>${esc(s.siteName)} · ${esc(s.city)}, ${esc(s.region)} · ${esc(s.phone)} · ${esc(s.email)}</p></footer>`,
  ].join('');
}

// Returns { status, title, description, image, type, noindex, ld[], body }.
function describe(path, origin) {
  const s = settings();
  const place = [s.city, s.region].filter(Boolean).join(', ');
  const brand = s.siteName;
  const heroP = db().sections['home-hero']?.[0];
  const defaultImage = heroP && photo(heroP.photoId)?.url;
  const base = { status: 200, type: 'website', image: defaultImage, ld: [business(s, origin)] };
  const stories = publishedStories();
  const posts = publishedPosts();
  const videos = db().videos || [];

  if (path === '/' || path === '') {
    return {
      ...base,
      title: s.seoTitle || `${brand} | Wedding Photographers in ${place}`,
      description: s.seoDescription,
      ld: [
        ...base.ld,
        { '@context': 'https://schema.org', '@type': 'WebSite', name: brand, url: origin + '/' },
        ...videos.filter((v) => v.featured || v.hero).map(videoLd),
      ],
      body: snapshot(s, {
        h1: `${brand}: Wedding Photography & Films in ${place}`,
        intro: s.seoDescription,
        sections: [[s.introHeading, clip(s.introText, 400)], [s.filmsTitle, s.filmsText]],
        links: [...stories.slice(0, 12).map((st) => [`/story/${st.slug}`, `${st.couple}: ${st.category} in ${st.location}`]), ...posts.slice(0, 6).map((p) => [`/blog/${p.slug}`, p.title])],
      }),
    };
  }
  if (path === '/stories') {
    return {
      ...base,
      title: `Wedding Stories | Real Weddings in ${place} | ${brand}`,
      description: `Real wedding stories photographed by ${brand}: candid moments, rituals and portraits from weddings in ${s.areaServed}.`,
      ld: [...base.ld, breadcrumb(origin, [['Home', '/'], ['Wedding Stories', '/stories']])],
      body: snapshot(s, { h1: 'Wedding Stories', links: stories.map((st) => [`/story/${st.slug}`, `${st.couple}: ${st.location}`]) }),
    };
  }
  const story = path.match(/^\/story\/([^/]+)\/?$/);
  if (story) {
    const st = stories.find((x) => x.slug === decodeURIComponent(story[1]));
    if (!st) return notFound(s);
    const banner = photo(st.bannerId) || photo(st.coverId);
    const imgs = st.gallery.map((g) => photo(g.photoId)).filter(Boolean);
    const where = st.location ? ` in ${st.location}` : '';
    return {
      ...base,
      title: `${st.couple} | ${st.category}${where} | ${brand}`,
      description: clip(st.excerpt || st.body || `${st.couple}'s ${st.category.toLowerCase()}${where}, photographed by ${brand}.`),
      image: banner?.url || defaultImage,
      type: 'article',
      ld: [
        ...base.ld,
        breadcrumb(origin, [['Home', '/'], ['Wedding Stories', '/stories'], [st.couple, `/story/${st.slug}`]]),
        {
          '@context': 'https://schema.org',
          '@type': 'ImageGallery',
          name: `${st.couple}: ${st.title || st.category}`,
          description: clip(st.excerpt || st.body, 300),
          ...(st.date ? { dateCreated: st.date } : {}),
          ...(st.location ? { contentLocation: { '@type': 'Place', name: st.location } } : {}),
          author: { '@id': `${origin}/#business` },
          image: imgs.slice(0, 20).map((p) => abs(origin, p.url)),
        },
      ],
      body: snapshot(s, { h1: `${st.couple}${st.title ? ': ' + st.title : ''}`, intro: st.excerpt, sections: [[`${st.category}${where}`, clip(st.body, 1200)]] }),
    };
  }
  if (path === '/blog') {
    return {
      ...base,
      title: `Wedding Blog: Planning Tips & Inspiration | ${brand}`,
      description: `Wedding planning tips, photography advice and real wedding inspiration from ${brand}, wedding photographers in ${place}.`,
      ld: [...base.ld, breadcrumb(origin, [['Home', '/'], ['Blog', '/blog']])],
      body: snapshot(s, { h1: 'Wedding Blog', links: posts.map((p) => [`/blog/${p.slug}`, p.title]) }),
    };
  }
  const post = path.match(/^\/blog\/([^/]+)\/?$/);
  if (post) {
    const p = posts.find((x) => x.slug === decodeURIComponent(post[1]));
    if (!p) return notFound(s);
    const cover = photo(p.coverId);
    const text = p.blocks.filter((b) => b.type === 'paragraph' || b.type === 'heading').map((b) => b.text).join(' ');
    return {
      ...base,
      title: `${p.title} | ${brand}`,
      description: clip(p.excerpt || text),
      image: cover?.url || defaultImage,
      type: 'article',
      published: p.publishedAt,
      ld: [
        ...base.ld,
        breadcrumb(origin, [['Home', '/'], ['Blog', '/blog'], [p.title, `/blog/${p.slug}`]]),
        {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: p.title,
          description: clip(p.excerpt || text, 300),
          datePublished: p.publishedAt,
          dateModified: p.updatedAt,
          ...(cover ? { image: [abs(origin, cover.url)] } : {}),
          author: { '@type': 'Organization', name: brand, url: origin + '/' },
          publisher: { '@id': `${origin}/#business` },
          mainEntityOfPage: `${origin}/blog/${p.slug}`,
          keywords: p.tags.join(', '),
        },
      ],
      body: snapshot(s, {
        h1: p.title,
        intro: p.excerpt,
        sections: p.blocks.filter((b) => b.type === 'heading' || b.type === 'paragraph').slice(0, 30).map((b) => (b.type === 'heading' ? [b.text, ''] : ['', b.text])),
      }),
    };
  }
  const pages = {
    '/portfolio': [`Wedding Photography Portfolio | ${brand}, ${place}`, `Browse our wedding photography portfolio: candid portraits, rituals and celebrations captured across ${s.areaServed}.`, 'Wedding Photography Portfolio'],
    '/films': [`Wedding Films & Videography in ${place} | ${brand}`, `Cinematic wedding films, highlight videos and pre-wedding films by ${brand}. Watch our latest wedding films from ${s.areaServed}.`, 'Wedding Films'],
    '/about': [`About Us | ${brand}: Wedding Photographers in ${place}`, clip(s.aboutText) || s.seoDescription, s.aboutHeading],
    '/contact': [`Contact & Bookings | ${brand}, ${place}`, `Check availability and packages for your wedding. Call ${s.phone} or send us your wedding details. We cover ${s.areaServed}.`, 'Contact Us'],
  };
  const key = path.replace(/\/+$/, '');
  if (pages[key]) {
    const [title, description, h1] = pages[key];
    const extra = key === '/films' ? videos.map(videoLd) : [];
    return {
      ...base,
      title,
      description,
      ld: [...base.ld, breadcrumb(origin, [['Home', '/'], [h1, key]]), ...extra],
      body: snapshot(s, {
        h1,
        intro: description,
        sections: key === '/about' ? [[s.aboutHeading, clip(s.aboutText, 2000)]] : [],
        links: key === '/films' ? videos.map((v) => [`https://www.youtube.com/watch?v=${v.youtubeId}`, v.title || 'Wedding film']) : [],
      }),
    };
  }
  const loc = path.match(/^\/wedding-photographer\/([^/]+)\/?$/);
  if (loc) {
    const l = publicLocations().find((x) => x.slug === decodeURIComponent(loc[1]));
    if (!l) return notFound(s);
    const cover = l.stories.map((st) => photo(st.coverId) || photo(st.bannerId)).find(Boolean);
    const intro = l.intro || `Candid wedding photography and cinematic films in ${l.name} by ${brand}. ${l.stories.length ? `See ${l.stories.length} real wedding${l.stories.length > 1 ? 's' : ''} we photographed in ${l.name}` : `We photograph weddings in ${l.name} and across ${s.areaServed}`}, and check your date.`;
    return {
      ...base,
      title: `Wedding Photographer in ${l.name} | ${brand}`,
      description: clip(intro),
      image: cover?.url || defaultImage,
      ld: [
        { ...business(s, origin), areaServed: [l.name, ...s.areaServed.split(',').map((a) => a.trim()).filter(Boolean)] },
        breadcrumb(origin, [['Home', '/'], ['Wedding Stories', '/stories'], [`Wedding photographer in ${l.name}`, `/wedding-photographer/${l.slug}`]]),
        ...(l.stories.length ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: `Weddings in ${l.name}`, itemListElement: l.stories.map((st, i) => ({ '@type': 'ListItem', position: i + 1, url: `${origin}/story/${st.slug}`, name: st.couple })) }] : []),
      ],
      body: snapshot(s, { h1: `Wedding Photographer in ${l.name}`, intro: clip(intro, 1000), links: l.stories.map((st) => [`/story/${st.slug}`, `${st.couple}: ${st.category} in ${st.location}`]) }),
    };
  }
  if (path === '/packages') {
    const pk = db().packages.filter((p) => p.published).sort((a, b) => a.order - b.order).map(packageOut);
    return {
      ...base,
      title: `Wedding Photography Packages & Prices | ${brand}`,
      description: clip(`${s.packagesIntro} Wedding photography and film packages by ${brand}, ${place}.`),
      ld: [
        ...base.ld,
        breadcrumb(origin, [['Home', '/'], ['Packages', '/packages']]),
        ...(pk.length ? [{ '@context': 'https://schema.org', '@type': 'OfferCatalog', name: `${brand} wedding packages`, itemListElement: pk.map((p) => ({ '@type': 'Offer', name: p.name, description: p.tagline || clip(p.description, 200), ...(p.total ? { price: p.total, priceCurrency: s.currency || 'INR' } : {}), seller: { '@id': `${origin}/#business` } })) }] : []),
      ],
      body: snapshot(s, { h1: 'Wedding Photography Packages', intro: s.packagesIntro, sections: pk.map((p) => [p.name, [p.tagline, p.priceLabel, ...p.highlights].filter(Boolean).join('. ')]) }),
    };
  }
  if (path === '/reviews') {
    const rv = publicReviews();
    return {
      ...base,
      title: `Reviews from Our Couples | ${brand}, ${place}`,
      description: rv.length ? clip(`What couples say about ${brand}: “${rv[0].text}”`) : `Kind words from couples who trusted ${brand} with their wedding photography and films.`,
      ld: [...base.ld, breadcrumb(origin, [['Home', '/'], ['Reviews', '/reviews']])],
      body: snapshot(s, { h1: 'Kind Words from Our Couples', sections: rv.slice(0, 40).map((r) => [`${r.name}${r.location ? `, ${r.location}` : ''}`, r.text]) }),
    };
  }
  // Private client pages: never indexed.
  if (/^\/(q|client|gallery)\//.test(path)) return { ...base, status: 200, title: s.siteName, description: '', noindex: true, ld: [], body: '' };
  if (path.startsWith('/studio')) return { ...base, status: 200, title: 'Studio', description: '', noindex: true, ld: [], body: '' };
  return notFound(s);
}

function notFound(s) {
  return { status: 404, title: `Page not found | ${s.siteName}`, description: '', noindex: true, ld: [], body: snapshot(s, { h1: 'Page not found' }) };
}

export function renderSeo(path, origin) {
  const s = settings();
  const d = describe(path.split('?')[0], origin);
  const canonical = origin + (path.split('?')[0].replace(/\/+$/, '') || '/');
  const image = d.image ? (d.image.startsWith('http') ? d.image : origin + d.image) : '';
  const head = [
    `<title>${esc(d.title)}</title>`,
    d.description && `<meta name="description" content="${esc(d.description)}" />`,
    path === '/' && s.seoKeywords && `<meta name="keywords" content="${esc(s.seoKeywords)}" />`,
    d.noindex ? `<meta name="robots" content="noindex, nofollow" />` : `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    !d.noindex && `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:site_name" content="${esc(s.siteName)}" />`,
    `<meta property="og:type" content="${d.type || 'website'}" />`,
    `<meta property="og:title" content="${esc(d.title)}" />`,
    d.description && `<meta property="og:description" content="${esc(d.description)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    image && `<meta property="og:image" content="${esc(image)}" />`,
    d.published && `<meta property="article:published_time" content="${esc(d.published)}" />`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${esc(d.title)}" />`,
    d.description && `<meta name="twitter:description" content="${esc(d.description)}" />`,
    image && `<meta name="twitter:image" content="${esc(image)}" />`,
    s.city && `<meta name="geo.placename" content="${esc(s.city)}" />`,
    ...d.ld.map((x) => `<script type="application/ld+json">${jsonLd(x)}</script>`),
  ]
    .filter(Boolean)
    .join('\n    ');
  return { status: d.status, head, body: d.body };
}

export function sitemap(origin) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    ['/', today, '1.0'],
    ['/stories', today, '0.9'],
    ['/portfolio', today, '0.8'],
    ['/films', today, '0.8'],
    ['/blog', today, '0.8'],
    ['/about', today, '0.6'],
    ['/contact', today, '0.7'],
    ...(db().packages.some((p) => p.published) ? [['/packages', today, '0.8']] : []),
    ...(db().reviews.some((r) => r.approved) ? [['/reviews', today, '0.6']] : []),
    ...publicLocations().map((l) => [`/wedding-photographer/${l.slug}`, today, '0.8']),
    ...publishedStories().map((s) => [`/story/${s.slug}`, (s.updatedAt || today).slice(0, 10), '0.8', s]),
    ...publishedPosts().map((p) => [`/blog/${p.slug}`, (p.updatedAt || today).slice(0, 10), '0.7']),
  ];
  const imagesFor = (s) =>
    s
      ? s.gallery
          .slice(0, 50)
          .map((g) => photo(g.photoId))
          .filter(Boolean)
          .map((p) => `<image:image><image:loc>${esc(abs(origin, p.url))}</image:loc></image:image>`)
          .join('')
      : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map(([loc, mod, pri, s]) => `  <url><loc>${esc(origin + loc)}</loc><lastmod>${mod}</lastmod><priority>${pri}</priority>${imagesFor(s)}</url>`).join('\n')}
</urlset>
`;
}

export function robots(origin) {
  return `User-agent: *
Allow: /
Disallow: /studio
Disallow: /api/
Disallow: /q/
Disallow: /client/
Disallow: /gallery/

Sitemap: ${origin}/sitemap.xml
`;
}
