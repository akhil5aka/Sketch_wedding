import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { ERP } from '../../shared/erp';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import { uid } from '../components/placement';
import { ShareBox, addDays, shortDate, todayStr, useBusiness, useMoney } from '../erp/util';

function totalsOf(q) {
  const subtotal = q.items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.rate) || 0), 0);
  const discount = Math.min(Number(q.discount) || 0, subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * (Number(q.taxRate) || 0)) / 100;
  return { subtotal, discount, taxable, tax, total: taxable + tax };
}

const cell = 'w-full rounded border border-stone-300 px-2 py-1.5 text-sm';

export default function QuoteEditor({ base }) {
  const { id } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const money = useMoney();
  const biz = useBusiness();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [packages, setPackages] = useState([]);

  useEffect(() => {
    api('/admin/packages').then(setPackages).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isNew) {
      api(`/admin/erp/quotes/${id}`).then((q) => { setForm(q); setSaved(q); }).catch((e) => toast(e.message, 'error'));
      return;
    }
    if (!biz.currency) return; // wait for business defaults
    const q = {
      title: 'Wedding photography & films',
      client: { name: '', phone: '', email: '', address: '' },
      issueDate: todayStr(),
      validUntil: addDays(todayStr(), 15),
      eventDate: '',
      items: [
        { id: uid(), description: 'Wedding day: candid + traditional photography (2 photographers)', qty: 1, rate: 0 },
        { id: uid(), description: 'Wedding film: cinematic highlight + full film', qty: 1, rate: 0 },
        { id: uid(), description: 'Premium album (40 sheets)', qty: 1, rate: 0 },
      ],
      discount: 0,
      taxRate: Number(biz.defaultTaxRate) || 0,
      notes: '',
      terms: biz.quoteTerms || '',
      status: 'draft',
    };
    const enquiryId = params.get('enquiry');
    if (enquiryId)
      Promise.all([api('/admin/enquiries'), api('/admin/packages').catch(() => [])]).then(([list, pkgs]) => {
        const e = list.find((x) => x.id === enquiryId);
        const pkg = e?.packageId && pkgs.find((p) => p.id === e.packageId);
        const fromPkg = pkg ? { title: pkg.name, items: pkg.items.map((i) => ({ ...i, id: uid() })) } : {};
        setForm(e ? { ...q, ...fromPkg, enquiryId, client: { name: e.name, phone: e.phone, email: e.email, address: '' }, eventDate: e.eventDate, notes: e.location ? `Venue: ${e.location}` : '' } : q);
      });
    else setForm(q);
  }, [id, isNew, params, toast, biz.currency, biz.defaultTaxRate, biz.quoteTerms]);

  const dirty = isNew || JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedWarning(dirty && !!form);
  if (!form) return <p className="text-sm text-stone-500">Loading…</p>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setItem = (iid, patch) => set({ items: form.items.map((i) => (i.id === iid ? { ...i, ...patch } : i)) });
  const t = totalsOf(form);

  async function save(extra = {}) {
    setBusy(true);
    try {
      const body = { ...form, ...extra };
      const q = isNew ? await api('/admin/erp/quotes', { method: 'POST', body }) : await api(`/admin/erp/quotes/${id}`, { method: 'PUT', body });
      setForm(q);
      setSaved(q);
      toast(`Quotation ${q.number} saved`);
      if (isNew) nav(`${base}/quotes/${q.id}`, { replace: true });
      return q;
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function convert() {
    const q = dirty ? await save() : form;
    if (!q) return;
    const b = await api(`/admin/erp/quotes/${q.id}/convert`, { method: 'POST' });
    toast(`Booking ${b.code} created with standard deliverables`);
    nav(`${base}/bookings/${b.id}`);
  }

  async function share() {
    const q = dirty ? await save() : form;
    if (!q) return;
    const out = await api(`/admin/erp/quotes/${q.id}/share`, { method: 'POST' });
    setForm(out);
    setSaved(out);
    toast('Client link ready');
  }
  function addPackage(pid) {
    const p = packages.find((x) => x.id === pid);
    if (!p) return;
    const blankItems = form.items.every((i) => !i.description || !Number(i.rate));
    set({ items: [...(blankItems ? [] : form.items), ...p.items.map((i) => ({ ...i, id: uid() }))], title: blankItems ? p.name : form.title });
  }

  async function remove() {
    if (!window.confirm(`Delete quotation ${form.number}?`)) return;
    await api(`/admin/erp/quotes/${id}`, { method: 'DELETE' });
    nav(`${base}/quotes`);
  }

  return (
    <>
      <PageHeader
        title={isNew ? 'New quotation' : `Quotation ${form.number}`}
        subtitle={form.bookingId ? 'Converted into a booking.' : 'Fill in the line items, then print it or save it as a PDF to send.'}
        actions={
          <>
            {!isNew && <Button variant="danger" onClick={remove}>Delete</Button>}
            {!isNew && <a href={`/api/admin/erp/quotes/${id}/pdf`} download onClick={(e) => dirty && e.preventDefault()} title={dirty ? 'Save first' : undefined}><Button variant="secondary" disabled={dirty}>Download PDF</Button></a>}
            {!isNew && <Button variant="secondary" onClick={() => window.open(`${base}/print/quote/${id}`, '_blank')} disabled={dirty}>Print</Button>}
            {!isNew && (form.bookingId ? (
              <Link to={`${base}/bookings/${form.bookingId}`}><Button variant="secondary">Open booking →</Button></Link>
            ) : (
              <Button variant="secondary" onClick={convert} disabled={busy}>Accept & create booking</Button>
            ))}
            <Button onClick={() => save()} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title="Client">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {['name', 'phone', 'email', 'address'].map((k) => (
                <Field key={k} label={{ name: 'Client name', phone: 'Phone', email: 'Email', address: 'Address' }[k]}>
                  <input className={inputCls} value={form.client[k]} onChange={(e) => set({ client: { ...form.client, [k]: e.target.value } })} />
                </Field>
              ))}
            </div>
          </Card>
          <Card
            title="Line items"
            actions={
              <>
                {packages.length > 0 && (
                  <select className="rounded-md border border-stone-300 px-2 py-2 text-sm" value="" onChange={(e) => addPackage(e.target.value)}>
                    <option value="">+ Add a package…</option>
                    {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(p.total)})</option>)}
                  </select>
                )}
                <Button variant="secondary" onClick={() => set({ items: [...form.items, { id: uid(), description: '', qty: 1, rate: 0 }] })}>+ Add item</Button>
              </>
            }
          >
            <div className="space-y-2">
              <div className="hidden grid-cols-[1fr_70px_120px_120px_32px] gap-2 text-xs font-medium uppercase text-stone-500 sm:grid"><span>Description</span><span>Qty</span><span>Rate</span><span className="text-right">Amount</span><span /></div>
              {form.items.map((i) => (
                <div key={i.id} className="grid grid-cols-[64px_minmax(0,1fr)_auto_28px] items-center gap-2 border-b border-stone-100 pb-3 sm:grid-cols-[1fr_70px_120px_120px_32px] sm:border-0 sm:pb-0">
                  <input className={`${cell} col-span-4 sm:col-span-1`} aria-label="Description" value={i.description} placeholder="Service / item" onChange={(e) => setItem(i.id, { description: e.target.value })} />
                  <input className={cell} type="number" min="0" step="any" aria-label="Quantity" placeholder="Qty" value={i.qty} onChange={(e) => setItem(i.id, { qty: e.target.value })} />
                  <input className={cell} type="number" min="0" step="any" aria-label="Rate" placeholder="Rate" value={i.rate} onChange={(e) => setItem(i.id, { rate: e.target.value })} />
                  <span className="self-center text-right text-sm tabular-nums">{money((Number(i.qty) || 0) * (Number(i.rate) || 0))}</span>
                  <button className="text-stone-400 hover:text-red-700" onClick={() => set({ items: form.items.filter((x) => x.id !== i.id) })} aria-label="Remove item">✕</button>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Notes & terms">
            <div className="grid gap-4">
              <Field label="Notes for the client"><textarea className={inputCls} rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
              <Field label="Terms & conditions" hint="Default terms come from Site text, contact & SEO → Business."><textarea className={inputCls} rows={5} value={form.terms} onChange={(e) => set({ terms: e.target.value })} /></Field>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {!isNew && (
            <Card title="Send to the client">
              {form.acceptedAt && <p className="mb-3 rounded-md bg-emerald-50 p-2 text-sm text-emerald-900">✓ Accepted online by <strong>{form.acceptedBy}</strong> on {shortDate(form.acceptedAt.slice(0, 10))}.</p>}
              {form.declinedAt && <p className="mb-3 rounded-md bg-red-50 p-2 text-sm text-red-900">Declined on {shortDate(form.declinedAt.slice(0, 10))}.{form.declineReason && <> Reason: “{form.declineReason}”</>}</p>}
              {form.shareToken ? (
                <>
                  <ShareBox
                    url={`${window.location.origin}/q/${form.shareToken}`}
                    phone={form.client.phone}
                    email={form.client.email}
                    subject={`Quotation ${form.number}`}
                    message={`Hi ${form.client.name.split(/\s|&/)[0] || ''}! Here's your quotation${form.eventDate ? ` for ${shortDate(form.eventDate)}` : ''}. You can confirm it online with one click:`}
                  />
                  <p className="mt-2 text-xs text-stone-500">{form.viewedAt ? `Opened by the client on ${shortDate(form.viewedAt.slice(0, 10))}.` : 'Not opened yet.'} When they accept, a booking is created and you get an alert.</p>
                </>
              ) : (
                <div className="space-y-2 text-sm text-stone-600">
                  <p>Share a link where the couple can read the quotation, download the PDF and accept it online. Accepting creates the booking automatically.</p>
                  <Button variant="secondary" onClick={share} disabled={busy}>Create client link</Button>
                </div>
              )}
            </Card>
          )}
          <Card title="Details">
            <div className="grid gap-3">
              <Field label="Status"><select className={inputCls} value={form.status} onChange={(e) => set({ status: e.target.value })}>{ERP.quoteStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
              <Field label="Title"><input className={inputCls} value={form.title} onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label="Event date"><input type="date" className={inputCls} value={form.eventDate} onChange={(e) => set({ eventDate: e.target.value })} /></Field>
              <Field label="Issue date"><input type="date" className={inputCls} value={form.issueDate} onChange={(e) => set({ issueDate: e.target.value })} /></Field>
              <Field label="Valid until"><input type="date" className={inputCls} value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></Field>
            </div>
          </Card>
          <Card title="Total">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-stone-500">Subtotal</dt><dd className="tabular-nums">{money(t.subtotal)}</dd></div>
              <div className="flex items-center justify-between gap-2"><dt className="text-stone-500">Discount</dt><dd><input type="number" min="0" className="w-28 rounded border border-stone-300 px-2 py-1 text-right text-sm" value={form.discount} onChange={(e) => set({ discount: e.target.value })} /></dd></div>
              <div className="flex items-center justify-between gap-2"><dt className="text-stone-500">Tax / GST %</dt><dd><input type="number" min="0" max="100" step="any" className="w-28 rounded border border-stone-300 px-2 py-1 text-right text-sm" value={form.taxRate} onChange={(e) => set({ taxRate: e.target.value })} /></dd></div>
              {t.tax > 0 && <div className="flex justify-between"><dt className="text-stone-500">Tax amount</dt><dd className="tabular-nums">{money(t.tax)}</dd></div>}
              <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(t.total)}</dd></div>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
