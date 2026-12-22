import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge, Button, Card, PageHeader, useToast } from '../ui';
import { useMe, useMoney } from '../erp/util';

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
      <PageHeader title="Enquiries" subtitle="Messages sent through the “Tell us your dream” forms on the site, with where each couple found you." />
      <SourcesReport />
      {loading && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
        {data?.map((e) => (
          <div key={e.id}>
            <button className="flex w-full items-center gap-3 p-4 text-left hover:bg-stone-50" onClick={() => toggle(e)}>
              {!e.read && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
              <span className={`min-w-0 flex-1 truncate ${e.read ? '' : 'font-semibold'}`}>
                {e.name} <span className="font-normal text-stone-500">· {[e.location, e.eventDate && `wedding ${formatDate(e.eventDate)}`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="hidden shrink-0 gap-1 sm:flex">
                {e.bookingId && <Badge tone="green">Booked</Badge>}
                {e.packageName && <Badge tone="blue">{e.packageName}</Badge>}
                <Badge>{e.channel}</Badge>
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
                <p className="text-xs text-stone-500">
                  Found you via <strong>{e.channel}</strong>
                  {e.utm?.campaign && ` · campaign “${e.utm.campaign}”`}
                  {e.referrer && ` · came from ${e.referrer}`}
                  {e.landing && ` · first page ${e.landing}`}
                  {e.packageName && ` · asked about the ${e.packageName} package`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {e.bookingId ? (
                    <Link to={`${base}/bookings/${e.bookingId}`}><Button>Open booking</Button></Link>
                  ) : (
                    <>
                      <Link to={`${base}/quotes/new?enquiry=${e.id}`}><Button>Create quotation</Button></Link>
                      <Link to={`${base}/bookings/new?enquiry=${e.id}`}><Button variant="secondary">Convert to booking</Button></Link>
                    </>
                  )}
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

function SourcesReport() {
  const me = useMe();
  const money = useMoney();
  const [year, setYear] = useState(new Date().getFullYear());
  const { data } = useApi(me.role === 'owner' ? `/admin/erp/sources?year=${year}` : null);
  if (!data?.rows.length) return null;
  const max = Math.max(...data.rows.map((r) => r.enquiries), 1);
  return (
    <Card
      title="Where your couples come from"
      className="mb-6"
      actions={<select className="rounded border border-stone-300 px-2 py-1 text-sm" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[0, 1, 2].map((n) => new Date().getFullYear() - n).map((y) => <option key={y}>{y}</option>)}</select>}
    >
      <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[520px] text-sm">
        <thead><tr className="text-left text-xs uppercase text-stone-500"><th className="pb-2 font-medium">Source</th><th className="pb-2 font-medium">Enquiries</th><th className="pb-2 text-right font-medium">Bookings</th><th className="pb-2 text-right font-medium">Conversion</th><th className="pb-2 text-right font-medium">Booked value</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {data.rows.map((r) => (
            <tr key={r.source}>
              <td className="py-2 pr-3">{r.source}</td>
              <td className="py-2 pr-3"><span className="flex items-center gap-2"><span className="inline-block h-2 rounded-full bg-stone-800" style={{ width: `${(r.enquiries / max) * 120}px` }} /><span className="tabular-nums">{r.enquiries}</span></span></td>
              <td className="py-2 text-right tabular-nums">{r.bookings}</td>
              <td className="py-2 text-right tabular-nums">{r.enquiries ? `${Math.round((Math.min(r.bookings, r.enquiries) / r.enquiries) * 100)}%` : '—'}</td>
              <td className="py-2 text-right tabular-nums">{money(r.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="mt-3 text-xs text-stone-500">From the “How did you hear about us?” answer on the form, or detected from the link they came from (e.g. Instagram, Google). Tip: put <code>?utm_source=instagram</code> on your Instagram bio link. Bookings you add by hand count under the source you pick on the booking.</p>
    </Card>
  );
}
