import { useState } from 'react';
import { api } from '../../lib/api';

const EMPTY = { name: '', email: '', phone: '', eventDate: '', location: '', message: '', website: '' };

export default function EnquiryForm() {
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState({ state: 'idle', message: '' });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setStatus({ state: 'sending', message: '' });
    try {
      await api('/enquiries', { method: 'POST', body: form });
      setForm(EMPTY);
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

  return (
    <form onSubmit={submit} className="grid gap-x-10 gap-y-6 md:grid-cols-2">
      <input className="field" placeholder="Your name *" value={form.name} onChange={set('name')} required maxLength={120} />
      <input className="field" type="email" placeholder="Email" value={form.email} onChange={set('email')} maxLength={200} />
      <input className="field" type="tel" placeholder="Phone / WhatsApp" value={form.phone} onChange={set('phone')} maxLength={40} />
      <input className="field" type="date" aria-label="Wedding date" value={form.eventDate} onChange={set('eventDate')} />
      <input className="field md:col-span-2" placeholder="Your dream destination / venue" value={form.location} onChange={set('location')} maxLength={200} />
      <textarea className="field md:col-span-2" rows={4} placeholder="Tell us about your celebration" value={form.message} onChange={set('message')} maxLength={5000} />
      {/* Honeypot: hidden from people, filled in by bots */}
      <input type="text" name="website" value={form.website} onChange={set('website')} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <div className="flex flex-col items-center gap-4 md:col-span-2">
        {status.state === 'error' && <p className="text-sm text-red-700">{status.message}</p>}
        <button className="btn-solid" disabled={status.state === 'sending'}>{status.state === 'sending' ? 'Sending…' : 'Send enquiry'}</button>
      </div>
    </form>
  );
}
