import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import Photo from '../../components/site/Photo';
import { Loading, ErrorState } from '../../components/site/Status';
import { ContactStudio, Panel, fmtDate, fmtMoney, usePrivatePage } from './common';

const STEP_TONE = { delivered: 'bg-emerald-600', review: 'bg-sky-600', 'in-progress': 'bg-gold', pending: 'bg-ink/20' };
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export default function ClientPage() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const { data: b, loading, error, setData } = useApi(`/client/portal/${token}`);
  usePrivatePage(b ? `${b.title} · ${b.business.name}` : 'Your booking');

  useEffect(() => {
    if (b && window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView({ behavior: 'smooth' });
  }, [b]);

  if (loading) return <Loading className="min-h-screen" />;
  if (error) return <ErrorState error={error} title="Link not found" />;
  const money = fmtMoney(b.business.currency);
  const paidPct = b.amount ? Math.min(100, (b.paid / b.amount) * 100) : 0;
  const docs = `/api/client/portal/${token}`;

  return (
    <div className="bg-sand/40 px-4 pb-24 pt-32 md:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="py-6 text-center">
          <p className="eyebrow mb-3">{b.code} · {b.statusLabel}</p>
          <h1 className="font-display text-3xl sm:text-4xl md:text-6xl">{b.title}</h1>
          {b.packageName && <p className="mt-3 font-light text-ink/60">{b.packageName}</p>}
        </header>

        {params.get('paid') === '1' && <Banner tone="green">Payment received. Thank you! Your receipt is below.</Banner>}
        {params.get('paid') === 'pending' && <Banner>We're confirming your payment. It will show here shortly.</Banner>}
        {params.get('paid') === 'failed' && <Banner tone="red">The payment didn't go through. Please try again or pay by UPI.</Banner>}

        {b.events.length > 0 && (
          <Panel eyebrow="Your celebration" title="Dates">
            <ul className="divide-y divide-ink/10">
              {b.events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-4">
                  <span className="font-display text-2xl">{e.name}</span>
                  <span className="text-right font-light text-ink/70">{fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{e.time && ` · ${e.time}`}{e.venue && <><br />{e.venue}</>}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {b.deliverables.length > 0 && (
          <Panel eyebrow="What we're making for you" title="Progress">
            <ul className="space-y-4">
              {b.deliverables.map((x) => (
                <li key={x.id} className="flex items-start gap-4 sm:items-center">
                  <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full sm:mt-0 ${STEP_TONE[x.status] || 'bg-ink/20'}`} />
                  <span className="flex flex-1 flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <span>{x.title}</span>
                  <span className="text-sm text-ink/60 sm:text-right">{x.status === 'delivered' ? `Delivered ${fmtDate(x.deliveredAt, { day: 'numeric', month: 'short' })}` : `${x.statusLabel}${x.dueDate ? ` · expected by ${fmtDate(x.dueDate, { day: 'numeric', month: 'short' })}` : ''}`}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {b.galleries.length > 0 && (
          <Panel eyebrow="Your photos" title="Galleries">
            <div className="grid gap-6 sm:grid-cols-2">
              {b.galleries.map((g) => (
                <Link key={g.token} to={`/gallery/${g.token}`} className="group block">
                  <div className="aspect-[3/2] overflow-hidden bg-sand">{g.cover && <Photo photo={g.cover} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" sizes="(min-width:640px) 50vw, 100vw" />}</div>
                  <p className="mt-3 font-display text-2xl">{g.title}</p>
                  <p className="text-sm text-ink/60">{g.count} photo{g.count === 1 ? '' : 's'}{g.locked ? ' · password protected' : ''}</p>
                </Link>
              ))}
            </div>
          </Panel>
        )}

        {b.amount > 0 && (
          <Panel eyebrow="Payments" title={b.balance > 0 ? `${money(b.balance)} to pay` : 'Fully paid. Thank you!'}>
            <div className="mb-2 flex justify-between text-sm text-ink/60"><span>Paid {money(b.paid)}</span><span>Total {money(b.amount)}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-sand"><div className="h-full rounded-full bg-gold" style={{ width: `${paidPct}%` }} /></div>
            {b.payments.length > 0 && (
              <ul className="mt-6 divide-y divide-ink/10 text-sm">
                {b.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span>{fmtDate(p.date)} · {p.method || 'Payment'}</span>
                    <span className="flex items-center gap-4"><span className="tabular-nums">{money(p.amount)}</span><a className="text-gold-dark underline" href={`${docs}/receipt/${p.id}`}>Receipt</a></span>
                  </li>
                ))}
              </ul>
            )}
            {b.claims.map((c) => (
              <p key={c.id} className="mt-3 bg-sand/60 px-4 py-3 text-sm">You told us you paid {money(c.amount)} on {fmtDate(c.date)}{c.reference ? ` (ref ${c.reference})` : ''}. We'll confirm it soon.</p>
            ))}
            {b.balance > 0 && <PayBox token={token} b={b} money={money} onClaimed={setData} />}
          </Panel>
        )}

        <Panel eyebrow="Documents" title="Paperwork">
          <div className="flex flex-wrap gap-4">
            {b.amount > 0 && <a className="btn-outline hover:bg-ink hover:text-ivory" href={`${docs}/invoice`}>Invoice {b.invoiceNumber}</a>}
            {b.quote && <a className="btn-outline hover:bg-ink hover:text-ivory" href={`${docs}/quote`}>Quotation {b.quote.number}</a>}
          </div>
        </Panel>

        <ReviewBox token={token} b={b} onSaved={setData} />
        <ContactStudio business={b.business} />
      </div>
    </div>
  );
}

function Banner({ children, tone }) {
  const cls = tone === 'green' ? 'bg-emerald-50 text-emerald-900' : tone === 'red' ? 'bg-red-50 text-red-900' : 'bg-white';
  return <p className={`p-4 text-center ${cls}`}>{children}</p>;
}

function PayBox({ token, b, money, onClaimed }) {
  const [amount, setAmount] = useState(b.pay.suggested?.amount || b.balance);
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const amt = Math.max(0, Math.min(b.balance, Number(amount) || 0));

  async function upiApp() {
    const { link } = await api(`/client/portal/${token}/upi?amount=${amt}`);
    window.location.href = link;
  }
  async function card() {
    setBusy(true);
    setMsg('');
    try {
      const { url } = await api(`/client/portal/${token}/razorpay`, { method: 'POST', body: { amount: amt } });
      window.location.href = url;
    } catch (e) {
      setMsg(e.message);
      setBusy(false);
    }
  }
  async function claim(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      onClaimed(await api(`/client/portal/${token}/claim`, { method: 'POST', body: { amount: amt, reference: ref } }));
      setRef('');
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (!b.pay.upi && !b.pay.razorpay && !b.pay.bankDetails) return null;

  return (
    <div className="mt-8 border-t border-ink/10 pt-8">
      <p className="eyebrow mb-4 !text-ink/50">Make a payment</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="block">
          <span className="block text-sm text-ink/60">Amount{b.pay.suggested ? ` · suggested: ${b.pay.suggested.label}` : ''}</span>
          <input type="number" min="1" max={b.balance} className="field w-48 text-2xl tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        {b.pay.suggested && Number(amount) !== b.balance && <button className="pb-3 text-xs uppercase tracking-[0.2em] text-gold-dark" onClick={() => setAmount(b.balance)}>Pay full balance ({money(b.balance)})</button>}
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        {b.pay.upi && (
          <div>
            <p className="mb-3 font-display text-xl">UPI (GPay, PhonePe, Paytm…)</p>
            {isMobile() ? (
              <button className="btn-solid" onClick={upiApp} disabled={!amt}>Pay {money(amt)} in your UPI app</button>
            ) : (
              <img src={`/api/client/portal/${token}/upi.svg?amount=${amt}`} alt={`UPI QR code for ${money(amt)}`} className="h-48 w-48 bg-white p-2 ring-1 ring-ink/10" />
            )}
            <p className="mt-3 text-sm text-ink/60">
              {isMobile() ? 'Or pay' : 'Scan with any UPI app, or pay'} to <span className="font-medium text-ink">{b.pay.upi.id}</span>{' '}
              <button className="text-gold-dark underline" onClick={() => navigator.clipboard?.writeText(b.pay.upi.id).then(() => setCopied(true))}>{copied ? 'copied' : 'copy'}</button>
            </p>
            <form onSubmit={claim} className="mt-5 space-y-3">
              <p className="text-sm">Paid? Let us know so we can send your receipt:</p>
              <input className="field" placeholder="UPI reference / UTR (optional)" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} />
              <button className="btn-outline hover:bg-ink hover:text-ivory" disabled={busy || !amt}>I've paid {money(amt)}</button>
            </form>
          </div>
        )}
        <div className="space-y-6">
          {b.pay.razorpay && (
            <div>
              <p className="mb-3 font-display text-xl">Card, net banking or wallet</p>
              <button className="btn-solid" onClick={card} disabled={busy || !amt}>{busy ? 'Opening…' : `Pay ${money(amt)} online`}</button>
              <p className="mt-2 text-xs text-ink/50">Secure payment by Razorpay. Your receipt appears here straight after.</p>
            </div>
          )}
          {b.pay.bankDetails && (
            <div>
              <p className="mb-2 font-display text-xl">Bank transfer</p>
              <p className="whitespace-pre-line text-sm font-light text-ink/75">{b.pay.bankDetails}</p>
            </div>
          )}
        </div>
      </div>
      {msg && <p className="mt-4 text-sm text-red-700">{msg}</p>}
    </div>
  );
}

function ReviewBox({ token, b, onSaved }) {
  const [rating, setRating] = useState(b.review?.rating || 5);
  const [text, setText] = useState(b.review?.text || '');
  const [name, setName] = useState(b.review?.name || b.client.name || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);

  if (b.review?.approved)
    return (
      <Panel id="review" eyebrow="Your review" title="Thank you for your kind words">
        <p className="font-display text-xl italic">“{b.review.text}”</p>
      </Panel>
    );

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      onSaved(await api(`/client/portal/${token}/review`, { method: 'POST', body: { rating, text, name } }));
      setSent(true);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel id="review" eyebrow="Your experience" title={b.review ? 'Your review' : 'Leave us a review'}>
      {sent || b.review ? <p className="mb-6 text-sm text-ink/60">Thank you! We'll add it to our website soon. You can still edit it below.</p> : <p className="mb-6 font-light text-ink/70">A few words from you help other couples find us. It means the world.</p>}
      <form onSubmit={submit} className="space-y-5">
        <div className="flex gap-1 text-3xl" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)} className={n <= rating ? 'text-gold' : 'text-ink/15'}>★</button>
          ))}
        </div>
        <textarea className="field" rows={4} placeholder="How was your experience with us?" value={text} onChange={(e) => setText(e.target.value)} maxLength={3000} required />
        <input className="field" placeholder="Your names as they should appear (e.g. Anna & Rahul)" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        {msg && <p className="text-sm text-red-700">{msg}</p>}
        <button className="btn-solid" disabled={busy}>{busy ? 'Sending…' : b.review ? 'Update review' : 'Send review'}</button>
      </form>
    </Panel>
  );
}
