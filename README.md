# Sketch Wedding

Wedding photography & films website with a hidden admin portal ("Studio") for
managing photos, layout, stories, the blog and enquiries.

## Run it

```bash
npm install
cp .env.example .env        # then set ADMIN_PASSWORD and SESSION_SECRET
npm run dev                 # site on http://localhost:5173, API on :4000
```

Admin portal: **http://localhost:5173/studio** (not linked anywhere on the site).
Without `ADMIN_PASSWORD` set, development uses `admin` / `changeme`.

On first start the server imports the existing content (the three stories in
`public/Stories`, home page images in `src/assets`) into its database, so
everything starts out editable.

## Production

```bash
npm run build
npm start                   # Express serves the API, uploads and the built site on $PORT
```

The admin portal needs this Node server: uploads and edits are saved on the
server's disk (`server/data/`, or `DATA_DIR`). Host it somewhere that runs Node
with a **persistent disk** (a VPS, Render/Railway with a volume, etc.).
A static host such as GitHub Pages cannot run the API.

`ADMIN_PASSWORD` is required in production; set `SESSION_SECRET` so logins
survive restarts, and `TRUST_PROXY=1` when behind a reverse proxy.
Back up `server/data/` (database + uploaded photos).

## What the admin can do

| Area | |
|---|---|
| Site photos & layout | Fill each slot on the site (hero slideshow, intro trio, films banner, featured gallery, portfolio, about strip). Add, drag to reorder and remove photos, with a live desktop/phone preview. |
| Per-photo layout | **Size**: Auto (packed into rows by aspect ratio), Full, Large 75%, Medium 50%, Small 33%. **Alignment**: left / center / right. **Fit**: fill (crop) or show whole. **Focal point**: click the photo to choose what stays in frame when cropped. **Caption**. |
| Auto-arrange by ratio | Reorders a gallery so landscapes pair up, portraits sit in threes and panoramas get a full row. |
| Media library | Drag-and-drop upload (shape and ratio detected automatically), alt text, see where a photo is used, single or bulk delete (also removes it from every page). |
| Stories | Create, edit, publish or unpublish and delete wedding stories: banner, cover, text, ratio-aware gallery. |
| Blog | Block editor (paragraph, heading, quote, image, gallery). Images can be sized, aligned and floated beside the text. Drafts, publish date, tags, preview. |
| Videos | Paste YouTube links (titles fetched automatically). Pick the **featured** film, which autoplays muted and looping full-width on the home page with a sound toggle, and optionally one to play **behind the home hero**. Others appear in a "Cinematic Moments" grid that previews on hover, and on the Films page grouped by section. |
| Enquiries | Messages from the "Tell us your dream" forms; mark as read or delete. |
| Site text & contact | Hero/intro/about copy, phone, WhatsApp, email, socials, featured video. |

## Instagram → stories

New Instagram posts can become wedding stories automatically (admin → **Stories → Connect Instagram**):

1. Switch the Instagram account to a **Business** or **Creator** account.
2. At developers.facebook.com create an app, add **Instagram → API setup with Instagram login**, add the account and **Generate token**.
3. Paste the token in the admin panel. It is stored on the server only and renewed automatically every week (tokens last 60 days).

The server checks every 30 minutes (`INSTAGRAM_SYNC_MINUTES`) and on **Sync now**. Each new post (or only posts with a chosen hashtag) becomes a story: the first line of the caption gives the names (`Anna & Rahul | Kochi` also sets the place, as does a line starting with 📍), the rest is the story text, hashtags are dropped, every photo of a carousel goes into the gallery and Reels use their cover. Photos are copied into the media library (Cloudinary when configured), because Instagram's image links expire. Imported stories arrive as drafts marked **To review** unless "Publish right away" is on, and are edited like any other story. A deleted story is not imported again. `INSTAGRAM_ACCESS_TOKEN` can be used instead of pasting the token.

## Studio ERP (admin → Studio)

| Area | |
|---|---|
| Dashboard | Income this month, money owed, upcoming shoots (30 days), deliveries due (14 days, overdue in red), tasks this week. |
| Calendar | Month view of shoots (booking event dates), delivery deadlines, task due dates, quotation expiry and your own appointments. |
| Bookings | Client, event dates and venues, package and agreed amount, status (enquiry → booked → editing → delivered…), payments received and balance due, expenses per booking, linked tasks, notes. |
| Deliveries | Every promised deliverable across all bookings (photos, highlight film, full film, album…) grouped as overdue / this week / later, with inline status changes. New bookings can add a standard set dated from the last event (30/45/60/75 days). |
| Tasks | Kanban board (To do / In progress / Done) with due dates, priority, assignee and booking link. |
| Quotations | Numbered quotes (Q-2026-001) with line items, discount and GST; print or save as PDF; "Accept & create booking" turns a quote into a booking with standard deliverables. Enquiries have "Create quotation" and "Convert to booking" buttons. |
| Finance | Income and expenses with categories and payment methods, monthly chart and table, profit and margin, clients who owe you, CSV export. |

Business details printed on quotations (legal name, GSTIN, address, bank/UPI details, default GST %, default terms) are under **Site text, contact & SEO**.

## SEO

Every public URL is served with its own `<title>`, meta description, canonical
URL, Open Graph/Twitter tags and JSON-LD structured data (LocalBusiness,
BreadcrumbList, ImageGallery for stories, BlogPosting for posts, VideoObject
for films). The HTML also contains a crawlable text snapshot of the page.
`/sitemap.xml` (including story images) and `/robots.txt` are generated, and
unknown pages return a real 404. Edit the wording under
**Site text, contact & SEO**; set **Website address** to the live domain.

After launch: add the site to Google Search Console and submit
`https://your-domain/sitemap.xml`, and create a Google Business Profile
that links to the site.

## Layout engine

`src/lib/justify.js` packs "Auto" photos into rows. Each row fills the
container width and every photo in it shares one height, so a 2:3 portrait
and a 3:2 landscape sit side by side without cropping. Row height adapts to
screen width. Photos with another size get a row of their own, aligned as
chosen.

## Structure

```
server/            Express API, JSON datastore, auth, first-run seed
src/shared/        Section definitions shared by server and client
src/lib/           API client, layout engine, formatting
src/components/site/  Public site components (Gallery, HeroSlider, Navbar…)
src/pages/         Public pages
src/admin/         Admin portal (lazy-loaded bundle)
```
