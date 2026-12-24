import { Link } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { Button, Card, PageHeader } from '../ui';
import { StatusBadge, shortDate, todayStr, useMoney } from '../erp/util';
import { QUOTE_TIERS, tierLabel } from '../../shared/quote';

// The four fixed package levels, each a saved template.
function Tiers({ base, money }) {
  const { data } = useApi('/admin/erp/quote-templates');
  return (
    <Card title="Package levels" actions={<Link to={`${base}/quotes/rates`}><Button variant="secondary">Rate card</Button></Link>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {QUOTE_TIERS.map((x) => {
          const t = (data || []).find((y) => y.tier === x.id);
          return (
            <div key={x.id} className="flex flex-col rounded-lg border border-stone-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{x.label}</p>
              <p className="mt-1 min-h-[2.5rem] text-sm">{t?.title || <span className="text-stone-400">Not set up yet</span>}</p>
              {t && (
                <p className="mt-2 text-lg font-semibold tabular-nums">{money(t.totals.total)}
                  <span className="block text-xs font-normal text-stone-500">Cost {money(t.totals.cost)} · profit {money(t.totals.profit)}</span>
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2 pt-1">
                {t && <Link to={`${base}/quotes/new?tier=${x.id}`}><Button>Quote</Button></Link>}
                <Link to={`${base}/quotes/tiers/${x.id}`}><Button variant="secondary">Edit</Button></Link>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export default function QuotesPage({ base }) {
  const { data, loading } = useApi('/admin/erp/quotes');
  const money = useMoney();
  const rows = (data || []).slice().sort((a, b) => b.number.localeCompare(a.number));
  const sentTotal = rows.filter((q) => q.status === 'sent').reduce((s, q) => s + q.totals.total, 0);
  return (
    <>
      <PageHeader title="Quotations" subtitle={`Cost-based quotes for clients: crew, albums and margin. Send a link, download the PDF, and turn accepted quotes into bookings.${sentTotal ? ` Awaiting reply: ${money(sentTotal)}.` : ''}`} actions={<Link to={`${base}/quotes/new`}><Button>+ New quotation</Button></Link>} />
      <div className="mb-6"><Tiers base={base} money={money} /></div>
      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-4 py-2.5 whitespace-nowrap">Number</th><th className="px-4 py-2.5">Client</th><th className="px-4 py-2.5">Issued</th><th className="px-4 py-2.5">Valid until</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Total</th><th className="px-4 py-2.5 text-right">Profit</th><th className="px-4 py-2.5" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((q) => (
              <tr key={q.id} className="hover:bg-stone-50">
                <td className="px-4 py-3"><Link to={`${base}/quotes/${q.id}`} className="font-medium hover:underline">{q.number}</Link></td>
                <td className="px-4 py-3">{q.client.name || '—'}<div className="text-xs text-stone-500">{q.title}{q.tier && ` · ${tierLabel(q.tier)}`}</div></td>
                <td className="px-4 py-3">{shortDate(q.issueDate)}</td>
                <td className={`px-4 py-3 ${q.status === 'sent' && q.validUntil && q.validUntil < todayStr() ? 'text-red-700' : ''}`}>{shortDate(q.validUntil)}</td>
                <td className="px-4 py-3"><StatusBadge list="quoteStatuses" value={q.status} /></td>
                <td className="px-4 py-3 text-right tabular-nums">{money(q.totals.total)}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${q.totals.profit < 0 ? 'text-red-700' : 'text-stone-600'}`}>{q.margin || q.tier ? money(q.totals.profit) : '—'}</td>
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
