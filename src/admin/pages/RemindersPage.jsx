import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { Badge, Button, Card, PageHeader, useToast } from '../ui';
import { mailLink, waLink } from '../erp/util';

const KIND = { payment: ['Payment', 'amber'], shoot: ['Shoot', 'blue'], delivery: ['Delivery', 'red'], quote: ['Quotation', 'blue'], review: ['Review', 'green'], enquiry: ['Enquiry', 'amber'], gallery: ['Gallery', 'green'], system: ['System', 'stone'] };

function ago(iso) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function RemindersPage({ base }) {
  const toast = useToast();
  const rem = useApi('/admin/reminders');
  const notes = useApi('/admin/notifications');
  const [showAll, setShowAll] = useState(false);

  async function done(r) {
    await api('/admin/reminders/dismiss', { method: 'POST', body: { id: r.id } });
    rem.setData((l) => l.filter((x) => x.id !== r.id));
    toast('Marked as done');
  }
  async function readAll() {
    await api('/admin/notifications/read', { method: 'POST', body: {} });
    notes.setData((l) => l.map((n) => ({ ...n, read: true })));
  }
  const open = async (n) => {
    if (!n.read) {
      api('/admin/notifications/read', { method: 'POST', body: { ids: [n.id] } });
      notes.setData((l) => l.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    }
  };
  const list = notes.data || [];
  const shown = showAll ? list : list.slice(0, 15);

  return (
    <>
      <PageHeader title="Reminders & alerts" subtitle="Who to nudge today, with the message already written: tap WhatsApp or Email, then mark it done. Below: everything clients did on the site." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card title={`To do today${rem.data ? ` (${rem.data.length})` : ''}`}>
          {rem.loading && !rem.data && <p className="text-sm text-stone-500">Loading…</p>}
          {rem.data && !rem.data.length && <p className="py-6 text-center text-sm text-stone-500">All caught up. Nothing needs a nudge today. 🎉</p>}
          <ul className="divide-y divide-stone-100">
            {rem.data?.map((r) => (
              <li key={r.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <Badge tone={KIND[r.kind]?.[1]}>{KIND[r.kind]?.[0] || r.kind}</Badge>
                      {r.bookingId ? <Link className="hover:underline" to={`${base}/bookings/${r.bookingId}`}>{r.title}</Link> : r.quoteId ? <Link className="hover:underline" to={`${base}/quotes/${r.quoteId}`}>{r.title}</Link> : r.link ? <Link className="hover:underline" to={`${base}/${r.link}`}>{r.title}</Link> : r.title}
                    </p>
                    {r.detail && <p className="mt-0.5 text-sm text-stone-500">{r.detail}</p>}
                  </div>
                  <Button variant="ghost" className="shrink-0 !px-2 !py-1 text-xs" onClick={() => done(r)}>Done ✓</Button>
                </div>
                {r.message && (
                  <div className="mt-2 rounded-md bg-stone-50 p-3 text-sm">
                    <p className="whitespace-pre-line break-words text-stone-700 [overflow-wrap:anywhere]">{r.message}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      {r.to?.phone && <a className="rounded bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700" href={waLink(r.to.phone, r.message)} target="_blank" rel="noreferrer">WhatsApp {r.to.name?.split(' ')[0]}</a>}
                      {r.to?.email && <a className="rounded border border-stone-300 bg-white px-2.5 py-1 hover:bg-stone-50" href={mailLink(r.to.email, r.title.replace(/^[^:]+:\s*/, ''), r.message)}>Email</a>}
                      <button className="rounded border border-stone-300 bg-white px-2.5 py-1 hover:bg-stone-50" onClick={() => navigator.clipboard?.writeText(r.message).then(() => toast('Message copied'))}>Copy</button>
                      {!r.to?.phone && !r.to?.email && <span className="self-center text-stone-500">No phone or email saved for them.</span>}
                    </div>
                  </div>
                )}
                {r.crew?.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-stone-500">Remind the crew:</span>
                    {r.crew.map((c) => <a key={c.phone} className="rounded border border-emerald-600 px-2.5 py-1 text-emerald-700 hover:bg-emerald-50" href={waLink(c.phone, c.message)} target="_blank" rel="noreferrer">WhatsApp {c.name}</a>)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Alerts" actions={list.some((n) => !n.read) && <Button variant="ghost" onClick={readAll}>Mark all read</Button>}>
          {!list.length && <p className="py-6 text-center text-sm text-stone-500">New enquiries, accepted quotations, payments, reviews and photo selections show up here.</p>}
          <ul className="divide-y divide-stone-100">
            {shown.map((n) => (
              <li key={n.id} className={`py-3 text-sm ${n.read ? 'text-stone-500' : ''}`}>
                <div className="flex items-start gap-2">
                  {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
                  <div className="min-w-0 flex-1">
                    {n.link ? <Link to={`${base}/${n.link}`} onClick={() => open(n)} className={`hover:underline ${n.read ? '' : 'font-medium text-stone-900'}`}>{n.title}</Link> : <span className={n.read ? '' : 'font-medium'}>{n.title}</span>}
                    {n.body && <p className="mt-0.5 line-clamp-3 whitespace-pre-line break-words text-xs text-stone-500">{n.body}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-stone-400">{ago(n.at)}</span>
                </div>
              </li>
            ))}
          </ul>
          {list.length > 15 && !showAll && <Button variant="ghost" className="mt-2 w-full" onClick={() => setShowAll(true)}>Show all {list.length}</Button>}
        </Card>
      </div>
    </>
  );
}
