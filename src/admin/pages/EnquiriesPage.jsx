import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge, Button, PageHeader, useToast } from '../ui';

export default function EnquiriesPage({ base }) {
  const { data, loading, setData } = useApi('/admin/enquiries');
  const [open, setOpen] = useState(null);
  const toast = useToast();

  async function markRead(e, read = true) {
    await api(`/admin/enquiries/${e.id}`, { method: 'PATCH', body: { read } });
    setData((list) => list.map((x) => (x.id === e.id ? { ...x, read } : x)));
  }
  async function remove(e) {
    if (!window.confirm(`Delete the enquiry from ${e.name}?`)) return;
    await api(`/admin/enquiries/${e.id}`, { method: 'DELETE' });
    setData((list) => list.filter((x) => x.id !== e.id));
    toast('Enquiry deleted');
  }
  const toggle = (e) => {
    setOpen(open === e.id ? null : e.id);
    if (!e.read) markRead(e);
  };

  return (
    <>
      <PageHeader title="Enquiries" subtitle="Messages sent through the “Tell us your dream” forms on the site." />
      {loading && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
        {data?.map((e) => (
          <div key={e.id}>
            <button className="flex w-full items-center gap-3 p-4 text-left hover:bg-stone-50" onClick={() => toggle(e)}>
              {!e.read && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
              <span className={`min-w-0 flex-1 truncate ${e.read ? '' : 'font-semibold'}`}>
                {e.name} <span className="font-normal text-stone-500">· {[e.location, e.eventDate && `wedding ${formatDate(e.eventDate)}`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-xs text-stone-500">{formatDate(e.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </button>
            {open === e.id && (
              <div className="space-y-3 bg-stone-50 px-4 pb-4 pt-1 text-sm">
                <div className="flex flex-wrap gap-4">
                  {e.email && <a className="text-sky-700 hover:underline" href={`mailto:${e.email}`}>{e.email}</a>}
                  {e.phone && <a className="text-sky-700 hover:underline" href={`tel:${e.phone}`}>{e.phone}</a>}
                  {e.phone && <a className="text-sky-700 hover:underline" href={`https://wa.me/${e.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                </div>
                <p className="whitespace-pre-line text-stone-700">{e.message || <em className="text-stone-400">No message</em>}</p>
                <div className="flex flex-wrap gap-2">
                  <Link to={`${base}/quotes/new?enquiry=${e.id}`}><Button>Create quotation</Button></Link>
                  <Link to={`${base}/bookings/new?enquiry=${e.id}`}><Button variant="secondary">Convert to booking</Button></Link>
                  <Button variant="secondary" onClick={() => markRead(e, !e.read)}>Mark as {e.read ? 'unread' : 'read'}</Button>
                  <Button variant="danger" onClick={() => remove(e)}>Delete</Button>
                </div>
              </div>
            )}
          </div>
        ))}
        {data && !data.length && <p className="p-10 text-center text-sm text-stone-500">No enquiries yet.</p>}
      </div>
      {data?.some((e) => !e.read) && <p className="mt-3 text-xs text-stone-500"><Badge tone="amber">●</Badge> unread</p>}
    </>
  );
}
