import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { ERP } from '../../shared/erp';
import { Button, PageHeader, Segmented, inputCls } from '../ui';
import { StatusBadge, shortDate, useMoney } from '../erp/util';

export default function BookingsPage({ base }) {
  const { data, loading } = useApi('/admin/erp/bookings');
  const money = useMoney();
  const [filter, setFilter] = useState('active');
  const [q, setQ] = useState('');
  const rows = (data || [])
    .filter((b) => (filter === 'active' ? !['closed', 'cancelled'].includes(b.status) : filter === 'all' ? true : b.status === filter))
    .filter((b) => !q || `${b.code} ${b.title} ${b.client.name} ${b.client.phone}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.firstDate || '9999').localeCompare(b.firstDate || '9999'));

  return (
    <>
      <PageHeader title="Bookings" subtitle="Every confirmed client: event dates, what you promised to deliver, and what they have paid." actions={<Link to={`${base}/bookings/new`}><Button>+ New booking</Button></Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={filter} onChange={setFilter} options={[['active', 'Active'], ['booked', 'Booked'], ['editing', 'Editing'], ['delivered', 'Delivered'], ['all', 'All']]} />
        <input className={`${inputCls} max-w-xs`} placeholder="Search name, phone, code…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="min-w-[200px] px-4 py-2.5">Booking</th><th className="px-4 py-2.5">Event date</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Amount</th><th className="px-4 py-2.5 text-right">Balance due</th><th className="px-4 py-2.5 text-right">Open deliverables</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((b) => (
              <tr key={b.id} className="hover:bg-stone-50">
                <td className="px-4 py-3"><Link to={`${base}/bookings/${b.id}`} className="font-medium hover:underline">{b.title}</Link><div className="text-xs text-stone-500">{b.code} · {b.client.name} {b.client.phone}</div></td>
                <td className="px-4 py-3 whitespace-nowrap">{shortDate(b.firstDate)}{b.lastDate && b.lastDate !== b.firstDate ? <span className="text-stone-400"> → {shortDate(b.lastDate)}</span> : ''}</td>
                <td className="px-4 py-3"><StatusBadge list="bookingStatuses" value={b.status} /></td>
                <td className="px-4 py-3 text-right tabular-nums">{money(b.amount)}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${b.balance > 0 ? 'font-medium text-amber-800' : 'text-emerald-700'}`}>{b.balance > 0 ? money(b.balance) : 'Paid'}</td>
                <td className="px-4 py-3 text-right tabular-nums">{b.openDeliverables || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !rows.length && <p className="p-10 text-center text-sm text-stone-500">No bookings here yet. Create one, or convert an accepted quotation.</p>}
      </div>
      <p className="mt-3 text-xs text-stone-500">Statuses: {ERP.bookingStatuses.map((s) => s.label).join(' → ')}</p>
    </>
  );
}
