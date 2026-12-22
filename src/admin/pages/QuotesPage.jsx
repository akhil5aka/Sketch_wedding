import { Link } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { Button, PageHeader } from '../ui';
import { StatusBadge, shortDate, todayStr, useMoney } from '../erp/util';

export default function QuotesPage({ base }) {
  const { data, loading } = useApi('/admin/erp/quotes');
  const money = useMoney();
  const rows = (data || []).slice().sort((a, b) => b.number.localeCompare(a.number));
  const sentTotal = rows.filter((q) => q.status === 'sent').reduce((s, q) => s + q.totals.total, 0);
  return (
    <>
      <PageHeader title="Quotations" subtitle={`Price quotes for clients. Download as PDF, and convert accepted quotes into bookings.${sentTotal ? ` Awaiting reply: ${money(sentTotal)}.` : ''}`} actions={<Link to={`${base}/quotes/new`}><Button>+ New quotation</Button></Link>} />
      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-4 py-2.5 whitespace-nowrap">Number</th><th className="px-4 py-2.5">Client</th><th className="px-4 py-2.5">Issued</th><th className="px-4 py-2.5">Valid until</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Total</th><th className="px-4 py-2.5" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((q) => (
              <tr key={q.id} className="hover:bg-stone-50">
                <td className="px-4 py-3"><Link to={`${base}/quotes/${q.id}`} className="font-medium hover:underline">{q.number}</Link></td>
                <td className="px-4 py-3">{q.client.name || '—'}<div className="text-xs text-stone-500">{q.title}</div></td>
                <td className="px-4 py-3">{shortDate(q.issueDate)}</td>
                <td className={`px-4 py-3 ${q.status === 'sent' && q.validUntil && q.validUntil < todayStr() ? 'text-red-700' : ''}`}>{shortDate(q.validUntil)}</td>
                <td className="px-4 py-3"><StatusBadge list="quoteStatuses" value={q.status} /></td>
                <td className="px-4 py-3 text-right tabular-nums">{money(q.totals.total)}</td>
                <td className="px-4 py-3 text-right"><a href={`/api/admin/erp/quotes/${q.id}/pdf`} download className="text-xs font-medium text-stone-600 hover:underline">PDF ↓</a></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !rows.length && <p className="p-10 text-center text-sm text-stone-500">No quotations yet.</p>}
      </div>
    </>
  );
}
