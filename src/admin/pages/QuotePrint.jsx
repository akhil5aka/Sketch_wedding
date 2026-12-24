import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { clientQuote } from '../../shared/quote';
import { shortDate, useBusiness, useMoney } from '../erp/util';

// A clean A4 page for printing or "Save as PDF".
export default function QuotePrint() {
  const { id } = useParams();
  const { data: q } = useApi(`/admin/erp/quotes/${id}`);
  const biz = useBusiness();
  const money = useMoney();
  useEffect(() => {
    if (q) document.title = `Quotation ${q.number} · ${q.client.name}`;
  }, [q]);
  if (!q || !biz.siteName) return <p className="p-10 font-sans text-sm">Loading…</p>;
  const cq = clientQuote(q);
  const t = cq.totals;
  const priced = cq.view === 'items';
  return (
    <div className="min-h-screen bg-stone-100 py-8 font-sans text-stone-900 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 print:hidden">
        <a href={`/api/admin/erp/quotes/${id}/pdf`} download className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm">Download PDF</a>
        <button onClick={() => window.print()} className="rounded-md bg-stone-900 px-4 py-2 text-sm text-white">Print</button>
      </div>
      <article className="mx-auto max-w-[210mm] bg-white p-[16mm] shadow print:shadow-none">
        <header className="flex items-start justify-between border-b border-stone-200 pb-6">
          <div>
            {biz.logoUrl ? <img src={biz.logoUrl} alt={biz.legalName || biz.siteName} className="max-h-[60px] max-w-[220px] object-contain" /> : <p className="font-display text-2xl uppercase tracking-[0.25em]">{biz.legalName || biz.siteName}</p>}
            <p className="mt-2 whitespace-pre-line text-xs leading-5 text-stone-600">{biz.businessAddress}{'\n'}{[biz.phone, biz.email].filter(Boolean).join(' · ')}{biz.gstin ? `\nGSTIN: ${biz.gstin}` : ''}</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-[0.3em] text-stone-500">Quotation</p>
            <p className="text-lg font-semibold">{q.number}</p>
            <p className="mt-1 text-xs text-stone-600">Issued {shortDate(q.issueDate)}{q.validUntil ? <><br />Valid until {shortDate(q.validUntil)}</> : ''}</p>
          </div>
        </header>
        <section className="grid grid-cols-2 gap-6 py-6 text-sm">
          <div>
            <p className="text-xs uppercase tracking-widest text-stone-500">Prepared for</p>
            <p className="mt-1 font-medium">{q.client.name}</p>
            <p className="whitespace-pre-line text-stone-600">{[q.client.address, q.client.phone, q.client.email].filter(Boolean).join('\n')}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-widest text-stone-500">Event</p>
            <p className="mt-1 font-medium">{q.title}</p>
            {q.eventDate && <p className="text-stone-600">{shortDate(q.eventDate)}</p>}
          </div>
        </section>
        <table className="w-full text-sm">
          <thead><tr className="border-y border-stone-300 text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2">Description</th>{priced && <><th className="w-16 py-2 text-right">Qty</th><th className="w-32 py-2 text-right">Rate</th></>}<th className="w-32 py-2 text-right">{cq.view === 'total' ? '' : 'Amount'}</th></tr></thead>
          {cq.sections.map((s, k) => (
            <tbody key={k}>
              {(cq.sections.length > 1 || s.name !== 'Services') && (
                <tr className="border-b border-stone-200">
                  <th colSpan={priced ? 4 : 1} className="pb-1.5 pt-4 text-left text-xs font-semibold uppercase tracking-widest text-amber-800">{s.name}</th>
                  {!priced && <td className="pb-1.5 pt-4 text-right font-medium tabular-nums">{s.amount != null && money(s.amount)}</td>}
                </tr>
              )}
              {s.lines.map((i, n) => (
                <tr key={n} className="border-b border-stone-100 align-top">
                  <td className="py-2 pr-4" colSpan={priced ? 1 : 2}>{priced ? i.description : `• ${i.description}`}</td>
                  {priced && <><td className="py-2 text-right tabular-nums">{i.qty}</td><td className="py-2 text-right tabular-nums">{money(i.rate)}</td><td className="py-2 text-right tabular-nums">{money(i.amount)}</td></>}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        <div className="ml-auto mt-4 w-72 space-y-1.5 text-sm">
          <div className="flex justify-between"><span className="text-stone-500">Subtotal</span><span className="tabular-nums">{money(t.subtotal)}</span></div>
          {t.discount > 0 && <div className="flex justify-between"><span className="text-stone-500">Discount</span><span className="tabular-nums">− {money(t.discount)}</span></div>}
          {q.taxRate > 0 && <div className="flex justify-between"><span className="text-stone-500">GST {q.taxRate}%</span><span className="tabular-nums">{money(t.tax)}</span></div>}
          <div className="flex justify-between border-t-2 border-stone-900 pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(t.total)}</span></div>
        </div>
        {q.notes && <section className="mt-8 text-sm"><p className="text-xs uppercase tracking-widest text-stone-500">Notes</p><p className="mt-1 whitespace-pre-line">{q.notes}</p></section>}
        {q.terms && <section className="mt-6 text-sm"><p className="text-xs uppercase tracking-widest text-stone-500">Terms</p><p className="mt-1 whitespace-pre-line text-stone-700">{q.terms}</p></section>}
        {biz.bankDetails && <section className="mt-6 text-sm"><p className="text-xs uppercase tracking-widest text-stone-500">Payment details</p><p className="mt-1 whitespace-pre-line text-stone-700">{biz.bankDetails}</p></section>}
        <p className="mt-12 text-center font-display text-lg italic text-stone-500">Thank you for considering us for your celebration.</p>
      </article>
    </div>
  );
}
