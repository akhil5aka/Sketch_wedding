import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import PhotoField from '../components/PhotoField';
import StorageCard from '../components/StorageCard';
import { setBusinessCache } from '../erp/util';

const GROUPS = [
  ['Brand', [['siteName', 'Studio name'], ['tagline', 'Tagline'], ['quote', 'Signature quote', 'area']]],
  ['Home page', [['heroTitle', 'Hero title'], ['heroSubtitle', 'Hero subtitle (used when a slide has no text)'], ['introHeading', 'Intro heading'], ['introText', 'Intro text', 'long'], ['servingLine', 'Locations line'], ['filmsTitle', 'Films banner title'], ['filmsText', 'Films banner text', 'area']]],
  ['Search engines (SEO)', [
    ['siteUrl', 'Website address (e.g. https://sketchwedding.com)'],
    ['seoTitle', 'Home page title in Google results (50–60 characters)'],
    ['seoDescription', 'Home page description in Google results (140–160 characters)', 'area'],
    ['seoKeywords', 'Keywords (comma separated)', 'area'],
    ['city', 'City'],
    ['region', 'State / region'],
    ['country', 'Country code (e.g. IN)'],
    ['areaServed', 'Areas you serve (comma separated)'],
    ['priceRange', 'Price range (e.g. ₹₹₹)'],
  ]],
  ['Business details (shown on quotations)', [
    ['legalName', 'Business / legal name'],
    ['gstin', 'GSTIN (optional)'],
    ['businessAddress', 'Business address', 'area'],
    ['currency', 'Currency code (e.g. INR)'],
    ['defaultTaxRate', 'Default GST / tax % for new quotes'],
    ['bankDetails', 'Bank / UPI details for payment', 'area'],
    ['quoteTerms', 'Default quotation terms', 'long'],
  ]],
  ['Client payments & availability', [
    ['upiId', 'UPI ID for client payments (e.g. sketchwedding@okicici)'],
    ['upiName', 'Name shown in the UPI app'],
    ['advancePercent', 'Advance to ask for, % of the total (e.g. 50)'],
    ['maxShootsPerDay', 'Shoots you can take on one day (enquiry form date check)'],
  ]],
  ['Packages page', [['packagesIntro', 'Intro text', 'area']]],
  ['About page', [['aboutHeading', 'Heading'], ['aboutText', 'Text', 'long']]],
  ['Contact', [['phone', 'Phone'], ['whatsapp', 'WhatsApp number (digits with country code)'], ['email', 'Email'], ['location', 'Studio location'], ['instagram', 'Instagram URL'], ['facebook', 'Facebook URL'], ['youtube', 'YouTube URL'], ['youtubeChannelId', 'YouTube channel ID (starts with UC…, for “Latest From Our Channel”)']]],
];

const LIMITS = { seoTitle: 60, seoDescription: 160 };
const STORAGE_NAME = { s3: 'Cloudflare R2 / S3', cloudinary: 'Cloudinary', blob: 'Vercel Blob' };

function GooglePreview({ form }) {
  const url = form.siteUrl || 'https://your-website.com';
  return (
    <div className="mb-5 rounded-md border border-stone-200 bg-white p-4 font-[arial,sans-serif]">
      <p className="mb-2 text-xs text-stone-500">Preview in Google search results</p>
      <p className="text-sm text-stone-700">{url.replace(/^https?:\/\//, '')}</p>
      <p className="truncate text-xl text-[#1a0dab]">{form.seoTitle || form.siteName}</p>
      <p className="line-clamp-2 text-sm text-stone-600">{form.seoDescription}</p>
    </div>
  );
}

export default function SettingsPage() {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/admin/settings').then((s) => { setForm(s); setSaved(s); });
  }, []);
  const dirty = form && JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedWarning(dirty);
  if (!form) return <p className="text-sm text-stone-500">Loading…</p>;

  async function save() {
    setBusy(true);
    try {
      const s = await api('/admin/settings', { method: 'PUT', body: form });
      setForm(s);
      setSaved(s);
      setBusinessCache(s);
      toast('Settings saved');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Site text & contact" subtitle='Long text fields: leave a blank line between paragraphs; start a line with "## " for a sub-heading.' actions={<Button onClick={save} disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save'}</Button>} />
      <div className="space-y-6">
        <Integrations />
        <StorageCard />
        <Card title="Logo">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[260px_1fr]">
            <PhotoField label="Studio logo" value={form.logoId || null} aspect="3/1" contain onChange={(id) => setForm({ ...form, logoId: id || '' })} />
            <div className="space-y-2 text-sm text-stone-600">
              <p>Shown at the top of every quotation (downloaded PDF and print view) and in the admin sidebar. Upload it in the picker, then press <strong>Save</strong>.</p>
              <p>Best results: a <strong>PNG with a transparent background</strong>, at least 600px wide, dark artwork on transparent (quotations are white). JPG works too.</p>
              {form.logoUrl && /\.(webp|gif|avif)$/i.test(form.logoUrl) && !form.logoUrl.includes('res.cloudinary.com') && (
                <p className="rounded-md bg-amber-50 p-2 text-amber-900">This file type can't go into a PDF. Upload the logo as PNG or JPG.</p>
              )}
            </div>
          </div>
        </Card>
        {GROUPS.map(([title, fields]) => (
          <Card key={title} title={title}>
            {title.startsWith('Search') && <GooglePreview form={form} />}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {fields.map(([k, label, type]) => (
                <Field key={k} label={label} className={type ? 'md:col-span-2' : ''} hint={LIMITS[k] ? `${(form[k] || '').length} / ${LIMITS[k]} characters` : undefined}>
                  {type ? (
                    <textarea className={inputCls} rows={type === 'long' ? 8 : 3} value={form[k] || ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                  ) : (
                    <input className={inputCls} value={form[k] || ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                  )}
                </Field>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

function Integrations() {
  const [i, setI] = useState(null);
  useEffect(() => {
    api('/admin/integrations').then(setI).catch(() => {});
  }, []);
  if (!i) return null;
  const row = (on, name, yes, no) => (
    <li className="flex gap-3 py-2">
      <span className={on ? 'text-emerald-600' : 'text-stone-300'}>{on ? '●' : '○'}</span>
      <span><strong className="font-medium">{name}</strong>: <span className="text-stone-600">{on ? yes : no}</span></span>
    </li>
  );
  return (
    <Card title="Connections">
      <ul className="divide-y divide-stone-100 text-sm">
        {row(i.email, 'Email alerts', `new enquiries, accepted quotes, payments and reviews are emailed to ${i.email?.to}, plus a morning summary.`, 'off. Set SMTP_URL (and NOTIFY_EMAIL) on the server, e.g. a Gmail app password: smtps://you%40gmail.com:app-password@smtp.gmail.com:465. Alerts still appear under Reminders & alerts.')}
        {row(i.razorpay, 'Online card payments (Razorpay)', 'couples can pay by card, net banking or wallet on their booking page; payments are recorded automatically.', 'off. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server. UPI payments below work without it.')}
        {row(i.photoStorage && i.photoStorage !== 'local', 'Photo storage', `photos are stored on ${STORAGE_NAME[i.photoStorage] || i.photoStorage}${i.cloudinary ? '; daily backups on Cloudinary' : ''}.`, "the server's disk (see Photo storage below).")}
        {row(i.database === 'redis', 'Database', 'Upstash Redis.', 'a file on the server disk.')}
        {row(i.instagram, 'Instagram', 'connected (Stories page).', 'not connected (Stories → Connect Instagram).')}
      </ul>
    </Card>
  );
}
