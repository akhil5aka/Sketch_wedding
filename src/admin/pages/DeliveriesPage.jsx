import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { ERP } from '../../shared/erp';
import { PageHeader, useToast } from '../ui';
import { addDays, relative, shortDate, todayStr } from '../erp/util';

const GROUPS = [
  ['overdue', 'Overdue', 'border-red-300 bg-red-50'],
  ['week', 'Due in the next 7 days', 'border-amber-300 bg-amber-50'],
  ['later', 'Later', 'border-stone-200 bg-white'],
  ['nodate', 'No due date', 'border-stone-200 bg-white'],
  ['delivered', 'Delivered', 'border-emerald-200 bg-emerald-50/50'],
];

export default function DeliveriesPage({ base }) {
  const { data: bookings, setData } = useApi('/admin/erp/bookings');
  const toast = useToast();
  const [showDone, setShowDone] = useState(false);
  const t0 = todayStr();
  const in7 = addDays(t0, 7);

  const items = (bookings || [])
    .filter((b) => b.status !== 'cancelled')
    .flatMap((b) => b.deliverables.map((d) => ({ ...d, booking: b })));
  const groupOf = (d) => (d.status === 'delivered' ? 'delivered' : !d.dueDate ? 'nodate' : d.dueDate < t0 ? 'overdue' : d.dueDate <= in7 ? 'week' : 'later');

  async function setStatus(d, status) {
    const b = d.booking;
    const deliverables = b.deliverables.map((x) => (x.id === d.id ? { ...x, status, deliveredAt: status === 'delivered' ? t0 : '' } : x));
    try {
      const updated = await api(`/admin/erp/bookings/${b.id}`, { method: 'PUT', body: { ...b, deliverables } });
      setData((list) => list.map((x) => (x.id === b.id ? updated : x)));
      if (status === 'delivered') toast(`Marked “${d.title}” delivered`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  return (
    <>
      <PageHeader title="Deliveries" subtitle="Every commitment you've made across all bookings, in order of urgency. Change a status here or inside the booking." />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {GROUPS.slice(0, 4).map(([k, label]) => (
          <div key={k} className="rounded-lg border border-stone-200 bg-white p-4">
            <p className="text-sm text-stone-500">{label}</p>
            <p className={`text-2xl font-semibold ${k === 'overdue' && items.some((d) => groupOf(d) === k) ? 'text-red-700' : ''}`}>{items.filter((d) => groupOf(d) === k).length}</p>
          </div>
        ))}
      </div>
      <div className="space-y-6">
        {GROUPS.map(([k, label, tone]) => {
          const list = items.filter((d) => groupOf(d) === k).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
          if (!list.length || (k === 'delivered' && !showDone)) return null;
          return (
            <section key={k}>
              <h2 className="mb-2 font-sans text-sm font-semibold text-stone-700">{label} · {list.length}</h2>
              <div className="space-y-2">
                {list.map((d) => (
                  <div key={d.booking.id + d.id} className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 ${tone}`}>
                    <div className="min-w-[220px] flex-1">
                      <p className="font-medium">{d.title}</p>
                      <Link to={`${base}/bookings/${d.booking.id}`} className="text-sm text-stone-600 hover:underline">{d.booking.title} · {d.booking.client.name}</Link>
                    </div>
                    <div className="w-40 text-sm">
                      <p>{shortDate(d.dueDate)}</p>
                      {d.status !== 'delivered' && d.dueDate && <p className={`text-xs ${k === 'overdue' ? 'font-medium text-red-700' : 'text-stone-500'}`}>{relative(d.dueDate)}</p>}
                      {d.status === 'delivered' && d.deliveredAt && <p className="text-xs text-emerald-700">delivered {shortDate(d.deliveredAt)}</p>}
                    </div>
                    <span className="w-28 text-sm text-stone-600">{d.assignee || '—'}</span>
                    <select className="rounded border border-stone-300 bg-white px-2 py-1.5 text-sm" value={d.status} onChange={(e) => setStatus(d, e.target.value)}>
                      {ERP.deliverableStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {bookings && !items.length && <p className="rounded-lg border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500">No deliverables yet. Add them inside a booking.</p>}
        {items.some((d) => d.status === 'delivered') && (
          <button className="text-sm text-stone-600 hover:underline" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide delivered' : 'Show delivered'}</button>
        )}
      </div>
    </>
  );
}
