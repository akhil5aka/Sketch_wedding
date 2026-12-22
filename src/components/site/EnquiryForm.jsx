import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { attribution } from '../../lib/attribution';
import { LEAD_SOURCES } from '../../shared/erp';

const EMPTY = { name: '', email: '', phone: '', eventDate: '', location: '', message: '', source: '', website: '' };

const AVAILABILITY = {
  available: ['text-emerald-700', '✓ Good news: this date is open. Send your details to hold it.'],
  limited: ['text-amber-700', 'Only one team left for this date. Get in touch soon!'],
  booked: ['text-red-700', "We're booked on this date, but message us: we may still be able to help, or suggest a team we trust."],
  past: ['text-ink/60', 'That date has passed. Pick your wedding date.'],
};

// Shows live date availability, records how the couple found the studio, and
// carries a chosen package (from /packages) into the enquiry.
export default function EnquiryForm({ packageId: fixedPackage }) {
  const [params] = useSearchParams();
  const packageId = fixedPackage || params.get('package') || '';
  const [pkg, setPkg] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState({ state: 'idle', message: '' });
  const [avail, setAvail] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (!packageId) return;
    api('/packages').then((list) => setPkg(list.find((p) => p.id === packageId) || null)).catch(() => {});
  }, [packageId]);

  useEffect(() => {
    if (!form.eventDate) return setAvail(null);
    let alive = true;
    const t = setTimeout(() => {
      api(`/client/availability?date=${form.eventDate}`).then((r) => alive && setAvail(r.status)).catch(() => alive && setAvail(null));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [form.eventDate]);

  async function submit(e) {
    e.preventDefault();
    setStatus({ state: 'sending', message: '' });
    try {
      await api('/enquiries', { method: 'POST', body: { ...form, ...attribution(), packageId: pkg?.id || null } });
      setForm(EMPTY);
      setAvail(null);
      setStatus({ state: 'sent', message: "Thank you! We've received your enquiry and will be in touch within a day or two." });
    } catch (err) {
      setStatus({ state: 'error', message: err.message });
    }
  }

  if (status.state === 'sent') {
    return (
      <div className="py-12 text-center fade-in">
        <p className="font-display text-3xl">Your dream is on its way to us.</p>
        <p className="mt-3 font-light text-ink/70">{status.message}</p>
        <button className="mt-8 text-xs uppercase tracking-[0.25em] text-gold" onClick={() => setStatus({ state: 'idle', message: '' })}>Send another</button>
      </div>
    );
  }

  const [tone, note] = AVAILABILITY[avail] || [];
  return (
    <form onSubmit={submit} className="grid gap-x-10 gap-y-6 md:grid-cols-2">
      {pkg && (
        <p className="border border-gold/40 bg-gold/5 px-4 py-3 text-sm md:col-span-2">
          Enquiring about the <strong className="font-medium">{pkg.name}</strong> package{pkg.priceLabel ? ` (${pkg.priceLabel})` : ''}.
        </p>
      )}
      <input className="field" placeholder="Your name *" value={form.name} onChange={set('name')} required maxLength={120} />
      <input className="field" type="email" placeholder="Email" value={form.email} onChange={set('email')} maxLength={200} />
      <input className="field" type="tel" placeholder="Phone / WhatsApp" value={form.phone} onChange={set('phone')} maxLength={40} />
      <div>
        <input className="field" type="date" aria-label="Wedding date" value={form.eventDate} onChange={set('eventDate')} />
        {note && <p className={`mt-2 text-sm ${tone}`} role="status">{note}</p>}
        {!form.eventDate && <p className="mt-2 text-xs text-ink/50">Pick your date to check availability.</p>}
      </div>
      <input className="field md:col-span-2" placeholder="Your dream destination / venue" value={form.location} onChange={set('location')} maxLength={200} />
      <textarea className="field md:col-span-2" rows={4} placeholder="Tell us about your celebration" value={form.message} onChange={set('message')} maxLength={5000} />
      <select className="field md:col-span-2" value={form.source} onChange={set('source')} aria-label="How did you hear about us?">
        <option value="">How did you hear about us? (optional)</option>
        {LEAD_SOURCES.map((s) => <option key={s}>{s}</option>)}
      </select>
      {/* Honeypot: hidden from people, filled in by bots */}
      <input type="text" name="website" value={form.website} onChange={set('website')} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <div className="flex flex-col items-center gap-4 md:col-span-2">
        {status.state === 'error' && <p className="text-sm text-red-700">{status.message}</p>}
        <button className="btn-solid" disabled={status.state === 'sending'}>{status.state === 'sending' ? 'Sending…' : 'Send enquiry'}</button>
      </div>
    </form>
  );
}
