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

The admin portal needs this Node server (Node 22.9+). A static host such as
GitHub Pages cannot run the API. `ADMIN_PASSWORD` is required in production;
set `SESSION_SECRET` so logins survive restarts. Behind Vercel, Render, Railway
or Fly the proxy is trusted automatically; behind your own nginx set
`TRUST_PROXY=1`.

## Deploying

Two things must survive restarts and redeploys: the **database** and the
**photos**. The database is a file in the data folder (`server/data/`) unless
Upstash Redis is set (`UPSTASH_REDIS_REST_URL` / `_TOKEN`). Photos go to the
first photo storage that is set up: **Cloudflare R2 / S3** (`S3_*`), then
**Cloudinary** (`CLOUDINARY_URL`), then Vercel Blob, else the data folder on
the server's disk (`PHOTO_STORAGE=s3|cloudinary|blob|local` forces one).

The server checks this at start and in **Admin → Site text & contact →
Photo storage**: if photos would go to a disk that is wiped while the database
keeps pointing at them (e.g. Render free + Upstash without R2/Cloudinary),
photo uploads and Instagram imports are refused with what to set up, instead
of turning into broken images after the next restart. On a host it can't
recognise it only warns (set `PERSISTENT_UPLOADS=1` to confirm the disk is
permanent).

| Host | What to do |
|---|---|
| **Railway** (recommended: simple and persistent) | New project → Deploy from GitHub (`railway.json` sets build, start and health check). Add the variables `ADMIN_USER`, `ADMIN_PASSWORD`, `SESSION_SECRET`. Then the service → **Add Volume**, mount path `/data`. That's all: the server sees `RAILWAY_VOLUME_MOUNT_PATH` and keeps the database, photos, originals and backups on the volume. R2 is optional (recommended once galleries get big: volumes are sized per GB, and R2 serves photos from Cloudflare's network). Don't set `DATA_DIR`, or point it inside `/data`. |
| **Render free** (current setup) | The disk is wiped on every restart, so both are required: Upstash Redis (`UPSTASH_REDIS_REST_URL` / `_TOKEN`) **and** photo storage, R2 (`S3_*`, recommended, see below) or `CLOUDINARY_URL` (10 MB per file on the free plan). `render.yaml` lists the variables. |
| **Render with a Disk** (paid) | Add a Disk mounted at `/var/data` and set `PERSISTENT_DIR=/var/data`. Upstash and R2 are then optional. |
| **Fly.io** | `fly volumes create data`, mount it at `/data` in `fly.toml`, set `PERSISTENT_DIR=/data`. |
| **VPS / Docker** | Keep the data folder on a mounted volume: `PERSISTENT_DIR=/srv/sketch-wedding` (or `-v sketch-data:/data` + `PERSISTENT_DIR=/data`). Run `npm ci && npm run build && npm start` behind nginx with `TRUST_PROXY=1`. |
| **Vercel** | Upstash Redis (Storage tab) is required, plus Vercel Blob or R2 for photos. Vercel caps request bodies at 4.5 MB: gallery uploads go straight from the browser to R2 / Blob, and media-library uploads go straight to Blob when it is connected (with R2 only, media-library photos must stay under 4.5 MB). |

Variables: `PERSISTENT_DIR` is the data folder on a persistent disk (it also
marks the disk as permanent); `DATA_DIR` sets the data folder explicitly
(wins over `PERSISTENT_DIR` and the Railway volume); `UPLOAD_DIR` /
`ORIGINALS_DIR` move just the photos; `PERSISTENT_UPLOADS=1` says the disk under
them survives restarts.

**Moving to cloud storage later.** After adding R2 (or Cloudinary) and
redeploying, open **Admin → Site text & contact → Photo storage** and press
**Move photos to cloud storage**: photos still on the server's disk are copied
there and the site switches to the new links (gallery originals go to the
private bucket). It works in rounds of ~20 s and is safe to run again. The
card also counts photos whose files are missing (lost with an earlier disk).

Back up the data folder (database + photos) when photos are on the disk.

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
2. At developers.facebook.com open the app → **Use cases → Instagram API → Customize → API setup with Unified login** (or **with Instagram login**) and generate an access token for the Instagram account (choose "never expires" if offered).
3. Paste the token in the admin panel. Both kinds work: `EAA…` (Unified / Facebook login; the Instagram account is found automatically) and `IGAA…` (Instagram login; renewed automatically every week, as these last 60 days). It is stored on the server only.

The server checks every 30 minutes (`INSTAGRAM_SYNC_MINUTES`) and on **Sync now**. Each new post (or only posts with a chosen hashtag) becomes a story: the first line of the caption gives the names (`Anna & Rahul | Kochi` also sets the place, as does a line starting with 📍), the rest is the story text, hashtags are dropped, every photo of a carousel goes into the gallery and Reels use their cover. Photos are copied into the media library (into the photo storage, see Deploying), because Instagram's image links expire. Imported stories arrive as drafts marked **To review** unless "Publish right away" is on, and are edited like any other story. A deleted story is not imported again. `INSTAGRAM_ACCESS_TOKEN` can be used instead of pasting the token.

## Studio ERP (admin → Studio)

| Area | |
|---|---|
| Dashboard | Income this month, money owed, upcoming shoots (30 days), deliveries due (14 days, overdue in red), tasks this week. |
| Calendar | Month view of shoots (booking event dates), delivery deadlines, task due dates, quotation expiry and your own appointments. |
| Bookings | Client, event dates and venues, package and agreed amount, status (enquiry → booked → editing → delivered…), payments received and balance due, expenses per booking, linked tasks, notes. |
| Deliveries | Every promised deliverable across all bookings (photos, highlight film, full film, album…) grouped as overdue / this week / later, with inline status changes. New bookings can add a standard set dated from the last event (30/45/60/75 days). |
| Tasks | Kanban board (To do / In progress / Done) with due dates, priority, assignee and booking link. |
| Quotations | Numbered quotes (Q-2026-001) costed by section (pre-production, production, post-production, or your own): crew × people × days, album types and other items at **your cost**, plus a **profit margin %** added on top, then discount and GST. The editor shows your cost, the client price and your profit. Choose what the client sees: every price, a price per section, or the total only (costs and margin are never shown). **Package levels**: Base, Medium, High and Premium templates to start from (edit them, or save any quotation as one). The **Rate card** holds default crew and album costs, section names and the default margin. Print or save as PDF; "Accept & create booking" turns a quote into a booking. Enquiries have "Create quotation" and "Convert to booking" buttons. |
| Finance | Income and expenses with categories and payment methods, monthly chart and table, profit and margin, clients who owe you, CSV export. |

Business details printed on quotations (legal name, GSTIN, address, bank/UPI details, default GST %, default terms) are under **Site text, contact & SEO**.

## Client pages, galleries & payments

Every couple gets private links (unguessable, not indexed by search engines), ready to send with one tap on WhatsApp or by email:

| Link | |
|---|---|
| `/q/…` quotation | The couple opens the quote (you get an alert when they do), downloads the PDF and taps **Accept & book**, which creates the booking with standard deliverables, or **Not for us** with a reason. |
| `/client/…` booking page | Event dates, progress of every deliverable, their galleries, what is paid and still due, paying (below), invoice / quotation / receipt PDFs, and a review form after delivery. |
| `/gallery/…` photo gallery | Optional password, expiry date and download switch. Couples heart their favourites for the album (with an optional limit) and send the selection; you get the list as text (file names) to copy into Lightroom. Downloads come as ZIPs of up to 100 photos. |

**Payments.** Set your UPI ID in **Settings → Client payments**: the booking page then shows a UPI QR code (or an "open your UPI app" button on phones) for the advance (Advance %) or the balance. The couple taps **I've paid**, you check your bank app and press **Confirm received** in Finance; the payment is recorded and the receipt (RCPT-2026-001) appears on their page. With `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` set they can also pay by card or net banking and it is recorded automatically. Invoices (INV-2026-001) are generated from the booking.

**Availability.** The enquiry form checks the chosen date against your bookings (**Shoots you can take on one day**) and tells the couple straight away if it is taken.

## Photo storage (Cloudflare R2)

Gallery uploads go **straight from the browser to storage**: the browser makes the clients' WebP and preview sizes itself and uploads every file in parallel, while the server only signs the uploads and records the photos. So a batch of 100–200 photos of 30–60 MB is limited by your internet upload speed, not by the server (Render's free plan has 0.1 CPU).

Where photos are stored (site photos, Instagram imports and galleries alike) is picked automatically: **R2/S3** when set up (below), else **Cloudinary** (`CLOUDINARY_URL`), else Vercel Blob, else the server's disk. `PHOTO_STORAGE=s3|cloudinary|blob|local` forces one; `GALLERY_STORAGE` forces one for client galleries only. Cloudinary's free plan refuses files over **10 MB** (`CLOUDINARY_MAX_MB`), so bigger originals are rejected up front with a message; use R2 for real shoots. R2 has 10 GB free and no download fees.

1. Cloudflare dashboard → **R2** → create **two buckets**, e.g. `sketch-wedding-public` (clients' WebPs) and `sketch-wedding-originals` (your originals; keep it private).
2. Open the public bucket → **Settings → Public access**: allow the `r2.dev` subdomain or connect a custom domain (e.g. `photos.yourdomain.com`). That URL is `S3_PUBLIC_URL`.
3. On **both** buckets → **Settings → CORS policy**, add (with your site's address):
   ```json
   [
     {
       "AllowedOrigins": ["https://www.yourdomain.com", "http://localhost:5173"],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["content-type", "cache-control"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
4. R2 → **Manage API tokens** → create a token with **Object Read & Write** on these two buckets. Note the Access Key ID, Secret Access Key and the S3 endpoint `https://<account-id>.r2.cloudflarestorage.com`.
5. Set the environment variables (Render / Railway → Variables):

| Variable | Value |
|---|---|
| `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | from the API token |
| `S3_BUCKET` | the public bucket |
| `S3_PRIVATE_BUCKET` | the private bucket for originals |
| `S3_PUBLIC_URL` | the public bucket's URL (`https://pub-….r2.dev` or your domain) |
| `S3_REGION` | optional, default `auto` (set e.g. `us-east-1` for AWS S3) |

Without `S3_PRIVATE_BUCKET` the originals go into the public bucket under `originals/…`: their names are random and never shown to clients, but anyone with an exact link could open them, so a separate private bucket is strongly recommended. Backblaze B2 and AWS S3 work the same way (path-style S3 API). Photos already uploaded stay where they are until you press **Move photos to cloud storage** (see Deploying); downloads of originals and single client photos come straight from R2 through short-lived signed links, ZIPs are still built by the server. `GALLERY_MAX_MB` (default 80) caps one original.

## Reminders, alerts & email

**Reminders & alerts** lists, each day, who to nudge with the message already written (WhatsApp or email): advance or balance due, shoots today/tomorrow (also to the crew), deliveries due, review requests after delivery, quotes about to expire or not answered. Alerts show everything clients did on the site. With `SMTP_URL` set (e.g. a Gmail app password: `smtps://you%40gmail.com:APP_PASSWORD@smtp.gmail.com:465`) alerts are also emailed to `NOTIFY_EMAIL` (or the site email), with a morning summary at 8 am (`TZ_STUDIO`, default Asia/Kolkata).

## Team accounts

**Admin → Team** adds people with their own login:

| Role | Can |
|---|---|
| Owner (`ADMIN_USER`) | Everything. |
| Manager | Everything except money (finance, payments, sources), team, backup and Instagram. |
| Team | Only **My work**: the shoots they are crew on, deliverables and tasks assigned to them (by name), with status updates. |

Deactivating someone or changing their password signs them out everywhere.

## Backup

**Admin → Backup** downloads everything as one JSON file and restores it (team logins and the Instagram connection are kept). A backup is also made every day: on the server disk (last 14) and, with Cloudinary, as a private file per weekday; with email set up, a copy is emailed on Mondays. Photos themselves stay in the photo storage (R2 / Cloudinary / the data folder).

## Packages, reviews & location pages

- **Packages** (`/packages`, shown in the menu once one is published): name, tagline, highlights, priced items ("From ₹…"), cover photo, "Most loved". "Get a quote" pre-fills the enquiry form, and packages can be added to a quotation in one click.
- **Reviews** (`/reviews`, and on the home page): add your own or approve the ones couples leave on their booking page; stars, featured, per-location.
- **Location pages** (`/wedding-photographer/kochi` …) are created automatically from the places of your published stories, with your stories and reviews there; add custom intro text, SEO title or new places under **Location pages**. They are in the sitemap and linked from the footer.
- **Where couples come from**: the enquiry form asks "How did you hear about us?" and also records the link they came from (`?utm_source=…`, Google, Instagram…); Enquiries shows a yearly table of enquiries, bookings and booked value per source.

## Custom domain

1. Buy a domain (e.g. sketchwedding.in).
2. Render → the service → **Settings → Custom Domains → Add**, then create the DNS record it shows (a `CNAME` to `sketch-wedding.onrender.com`, or the `A` record for the bare domain) at your domain provider. HTTPS is automatic.
3. Admin → **Site text, contact & SEO → Website address**: put the new address, so links sent to clients, the sitemap and Google use it.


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
