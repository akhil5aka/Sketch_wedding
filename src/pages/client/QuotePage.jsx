import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { Loading, ErrorState } from '../../components/site/Status';
import { ContactStudio, Panel, fmtDate, fmtMoney, usePrivatePage } from './common';

// Section-grouped lines, priced at the level of detail the studio chose.
function QuoteLines({ q, money }) {
  const priced = q.view === 'items';
  const showHeads = q.sections.length > 1 || q.sections[0]?.name !== 'Services';
  return (
    <table className="mt-8 w-full text-left">
      <thead>
        <tr className="border-b border-ink/30 text-[11px] uppercase tracking-[0.15em] text-ink/50">
          <th className="py-3 font-normal">Description</th>
          {priced && <><th className="hidden py-3 text-right font-normal sm:table-cell">Qty</th><th className="hidden py-3 text-right font-normal sm:table-cell">Rate</th></>}
          <th className="py-3 text-right font-normal">{q.view === 'total' ? '' : 'Amount'}</th>
        </tr>
      </thead>
      {q.sections.map((s, k) => (
        <tbody key={k}>
          {showHeads && (
            <tr className="border-b border-ink/10">
              <th colSpan={priced ? 4 : 1} className="pb-2 pt-5 text-[11px] font-normal uppercase tracking-[0.2em] text-gold-dark">{s.name}</th>
              {!priced && <td className="pb-2 pt-5 text-right tabular-nums">{s.amount != null && money(s.amount)}</td>}
            </tr>
          )}
          {s.lines.map((i, n) => (
            <tr key={n} className="border-b border-ink/10 align-top">
              <td className="py-3 pr-4" colSpan={priced ? 1 : 2}>
                {priced ? i.description : <span className="font-light">{i.description}</span>}
                {priced && i.qty !== 1 && <span className="block text-xs text-ink/50 sm:hidden">{i.qty} × {money(i.rate)}</span>}
              </td>
              {priced && (
                <>
                  <td className="hidden py-3 text-right tabular-nums sm:table-cell">{i.qty}</td>
                  <td className="hidden py-3 text-right tabular-nums sm:table-cell">{money(i.rate)}</td>
                  <td className="py-3 text-right tabular-nums">{money(i.amount)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

export default function QuotePage() {
  const { token } = useParams();
  const { data: q, loading, error, setData } = useApi(`/client/quote/${token}`);
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  usePrivatePage(q ? `Quotation ${q.number} · ${q.business.name}` : 'Quotation');
  if (loading) return <Loading className="min-h-screen" />;
  if (error) return <ErrorState error={error} title="Link not found" />;
  const money = fmtMoney(q.business.currency);

  async function act(path, body) {
    setBusy(true);
    setErr('');
    try {
      setData(await api(`/client/quote/${token}/${path}`, { method: 'POST', body }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-sand/40 px-4 pb-24 pt-32 md:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {q.status === 'accepted' && (
          <div className="bg-ink p-8 text-center text-ivory md:p-12">
            <p className="eyebrow mb-3 !text-gold-light">Confirmed</p>
            <h1 className="font-display text-4xl md:text-5xl">Thank you{q.acceptedBy ? `, ${q.acceptedBy.split(' ')[0]}` : ''}! 🎉</h1>
            <p className="mx-auto mt-4 max-w-xl font-light text-ivory/80">We can't wait to be part of your celebration. Your booking page has your dates, payments, documents and, later, your photos.</p>
            {q.portalToken && <Link to={`/client/${q.portalToken}`} className="btn-outline mt-8 hover:bg-ivory hover:text-ink">Open your booking page</Link>}
          </div>
        )}
        <Panel>
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              {q.business.logoUrl ? <img src={q.business.logoUrl} alt={q.business.name} className="mb-3 max-h-14 max-w-[200px] object-contain" /> : <p className="font-display text-2xl uppercase tracking-[0.3em]">{q.business.name}</p>}
              <p className="text-sm text-ink/60">{q.business.address}</p>
            </div>
            <div className="text-right">
              <p className="eyebrow">Quotation</p>
              <p className="font-display text-3xl">{q.number}</p>
              <p className="text-sm text-ink/60">Issued {fmtDate(q.issueDate)}{q.validUntil && <><br />Valid until {fmtDate(q.validUntil)}</>}</p>
            </div>
          </div>
          <div className="my-8 h-px bg-ink/10" />
          <div className="grid gap-6 sm:grid-cols-2">
            <div><p className="eyebrow mb-1 !text-ink/50">Prepared for</p><p className="text-lg">{q.client.name}</p></div>
            <div><p className="eyebrow mb-1 !text-ink/50">Event</p><p className="text-lg">{q.title}</p>{q.eventDate && <p className="text-ink/60">{fmtDate(q.eventDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>}</div>
          </div>
          <QuoteLines q={q} money={money} />
          <dl className="ml-auto mt-6 max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-ink/60">Subtotal</dt><dd className="tabular-nums">{money(q.totals.subtotal)}</dd></div>
            {q.totals.discount > 0 && <div className="flex justify-between"><dt className="text-ink/60">Discount</dt><dd className="tabular-nums">− {money(q.totals.discount)}</dd></div>}
            {q.taxRate > 0 && <div className="flex justify-between"><dt className="text-ink/60">GST {q.taxRate}%</dt><dd className="tabular-nums">{money(q.totals.tax)}</dd></div>}
            <div className="flex justify-between border-t border-ink pt-2 text-lg"><dt>Total</dt><dd className="tabular-nums">{money(q.totals.total)}</dd></div>
          </dl>
          {q.notes && <div className="mt-8"><p className="eyebrow mb-2 !text-ink/50">Notes</p><p className="whitespace-pre-line font-light">{q.notes}</p></div>}
          {q.terms && <div className="mt-6"><p className="eyebrow mb-2 !text-ink/50">Terms</p><p className="whitespace-pre-line text-sm font-light text-ink/75">{q.terms}</p></div>}
          <p className="mt-8 text-sm"><a href={`/api/client/quote/${token}/pdf`} className="text-gold-dark underline">Download as PDF</a></p>
        </Panel>

        {q.canAccept && !declining && (
          <Panel eyebrow="Ready to book?" title="Confirm this quotation">
            <form onSubmit={(e) => { e.preventDefault(); act('accept', { name, agree }); }} className="space-y-5">
              <input className="field" placeholder="Type your full name *" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
              <label className="flex items-start gap-3 text-sm font-light">
                <input type="checkbox" className="mt-1 accent-[#a8844f]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>I accept this quotation{q.terms ? ' and its terms' : ''}, and would like to book {q.business.name}{q.eventDate ? ` for ${fmtDate(q.eventDate)}` : ''}.</span>
              </label>
              {err && <p className="text-sm text-red-700">{err}</p>}
              <div className="flex flex-wrap items-center gap-6">
                <button className="btn-solid" disabled={busy || !agree || !name.trim()}>{busy ? 'Confirming…' : 'Accept & book'}</button>
                <button type="button" className="text-xs uppercase tracking-[0.2em] text-ink/50 hover:text-ink" onClick={() => setDeclining(true)}>Not for us</button>
              </div>
            </form>
          </Panel>
        )}
        {declining && q.canAccept && (
          <Panel title="Let us know why">
            <textarea className="field" rows={3} placeholder="Optional: budget, dates, or anything we could do differently" value={reason} onChange={(e) => setReason(e.target.value)} />
            {err && <p className="mt-3 text-sm text-red-700">{err}</p>}
            <div className="mt-6 flex gap-6">
              <button className="btn-solid" disabled={busy} onClick={() => act('decline', { reason })}>Decline quotation</button>
              <button className="text-xs uppercase tracking-[0.2em] text-ink/50" onClick={() => setDeclining(false)}>Back</button>
            </div>
          </Panel>
        )}
        {q.expired && <Panel><p className="text-center">This quotation expired on {fmtDate(q.validUntil)}. Message us and we'll send you an updated one.</p></Panel>}
        {q.status === 'rejected' && <Panel><p className="text-center font-light">You declined this quotation. If anything changes, we'd love to hear from you.</p></Panel>}
        <ContactStudio business={q.business} />
      </div>
    </div>
  );
}
