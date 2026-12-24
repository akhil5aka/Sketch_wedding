import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { ERP } from '../../shared/erp';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import { uid } from '../components/placement';
import { ShareBox, addDays, shortDate, todayStr, useBusiness, useMoney } from '../erp/util';
import { QuoteSection, newItem } from '../components/QuoteSections';
import { CLIENT_VIEWS, QUOTE_TIERS, quoteTotals, tierLabel } from '../../shared/quote';

const PRICING = ['sections', 'margin', 'discount', 'taxRate', 'clientView', 'tier'];
// Fresh ids so a template's items never share ids with the quotation's.
const copySections = (sections) => sections.map((s) => ({ ...s, id: uid(), items: s.items.map((i) => ({ ...i, id: uid() })) }));
const fromTemplate = (t) => ({ ...Object.fromEntries(PRICING.map((k) => [k, t[k]])), sections: copySections(t.sections), title: t.title || '', ...(t.notes ? { notes: t.notes } : {}) });
const blankSections = (rates) => (rates.sections?.length ? rates.sections : ['Pre-production', 'Production (shoot days)', 'Post-production']).map((name) => ({ id: uid(), name, items: [] }));
const isEmpty = (f) => f.sections.every((s) => !s.items.length);

// Quotations, and (with `tier`) the saved Base/Medium/High/Premium templates.
export default function QuoteEditor({ base, template = false }) {
  const params0 = useParams();
  const id = template ? params0.tier : params0.id;
  const isNew = !template && id === 'new';
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const money = useMoney();
  const biz = useBusiness();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [packages, setPackages] = useState([]);
  const [rates, setRates] = useState(null);
  const [tiers, setTiers] = useState([]);

  useEffect(() => {
    api('/admin/packages').then(setPackages).catch(() => {});
    api('/admin/erp/quote-setup').then(setRates).catch(() => setRates({ crew: [], albums: [], sections: [], margin: 0 }));
    api('/admin/erp/quote-templates').then(setTiers).catch(() => {});
  }, []);

  useEffect(() => {
    if (template) {
      api('/admin/erp/quote-templates').then((list) => {
        const t = list.find((x) => x.tier === id) || { tier: id, title: '', sections: [], margin: 30, discount: 0, taxRate: 0, clientView: 'sections', notes: '' };
        setForm(t);
        setSaved(t);
      }).catch((e) => toast(e.message, 'error'));
      return;
    }
    if (!isNew) {
      api(`/admin/erp/quotes/${id}`).then((q) => { setForm(q); setSaved(q); }).catch((e) => toast(e.message, 'error'));
      return;
    }
    if (!biz.currency || !rates) return; // wait for business defaults and the rate card
    let q = {
      title: 'Wedding photography & films',
      client: { name: '', phone: '', email: '', address: '' },
      issueDate: todayStr(),
      validUntil: addDays(todayStr(), 15),
      eventDate: '',
      sections: blankSections(rates),
      margin: Number(rates.margin) || 0,
      clientView: 'items',
      tier: '',
      discount: 0,
      taxRate: Number(biz.defaultTaxRate) || 0,
      notes: '',
      terms: biz.quoteTerms || '',
      status: 'draft',
    };
    const tierId = params.get('tier');
    const enquiryId = params.get('enquiry');
    Promise.all([
      tierId ? api('/admin/erp/quote-templates').catch(() => []) : [],
      enquiryId ? api('/admin/enquiries').catch(() => []) : [],
      enquiryId ? api('/admin/packages').catch(() => []) : [],
    ]).then(([tpls, list, pkgs]) => {
      const t = tpls.find((x) => x.tier === tierId);
      if (t) q = { ...q, ...fromTemplate(t), taxRate: t.taxRate || q.taxRate };
      const e = list.find((x) => x.id === enquiryId);
      const pkg = e?.packageId && pkgs.find((p) => p.id === e.packageId);
      if (pkg && !t) q = { ...q, title: pkg.name, margin: 0, sections: [{ id: uid(), name: pkg.name, items: pkg.items.map((i) => ({ ...newItem('item'), description: i.description, qty: i.qty, cost: i.rate })) }] };
      if (e) q = { ...q, enquiryId, client: { name: e.name, phone: e.phone, email: e.email, address: '' }, eventDate: e.eventDate, notes: e.location ? `Venue: ${e.location}` : q.notes };
      setForm(q);
    });
  }, [id, isNew, template, params, toast, rates, biz.currency, biz.defaultTaxRate, biz.quoteTerms]);

  const dirty = isNew || JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedWarning(dirty && !!form);
  if (!form || !rates) return <p className="text-sm text-stone-500">Loading…</p>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setSection = (sid, sec) => set({ sections: form.sections.map((x) => (x.id === sid ? sec : x)) });
  const moveSection = (k, dir) => {
    const list = form.sections.slice();
    const j = k + dir;
    if (j < 0 || j >= list.length) return;
    [list[k], list[j]] = [list[j], list[k]];
    set({ sections: list });
  };
  const t = quoteTotals(form);

  function applyTier(tid) {
    const tpl = tiers.find((x) => x.tier === tid);
    if (!tpl) return;
    if (!isEmpty(form) && !window.confirm(`Replace the sections and prices with the ${tierLabel(tid)} template?`)) return;
    set({ ...fromTemplate(tpl), title: tpl.title || form.title, notes: tpl.notes || form.notes });
  }

  async function saveAsTier(tid) {
    if (!tid) return;
    const exists = tiers.find((x) => x.tier === tid);
    if (!window.confirm(`${exists ? 'Replace' : 'Save'} the ${tierLabel(tid)} template with this quotation's sections, margin, discount, GST and title? Client details and dates are not saved in templates.`)) return;
    try {
      const out = await api(`/admin/erp/quote-templates/${tid}`, { method: 'PUT', body: { ...form, sections: copySections(form.sections), notes: '' } });
      setTiers((list) => [...list.filter((x) => x.tier !== tid), out]);
      toast(`${tierLabel(tid)} template saved`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function save(extra = {}) {
    setBusy(true);
    try {
      const body = { ...form, ...extra };
      if (template) {
        const out = await api(`/admin/erp/quote-templates/${id}`, { method: 'PUT', body });
        setForm(out);
        setSaved(out);
        toast(`${tierLabel(id)} template saved`);
        return out;
      }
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
    const sec = { id: uid(), name: p.name, items: p.items.map((i) => ({ ...newItem('item'), description: i.description, qty: i.qty, cost: i.rate })) };
    set({ sections: [...form.sections.filter((x) => x.items.length), sec], title: isEmpty(form) ? p.name : form.title });
  }
  function addSection(name) {
    if (!name) return;
    set({ sections: [...form.sections, { id: uid(), name: name === 'custom' ? 'New section' : name, items: [] }] });
  }

  async function remove() {
    if (!window.confirm(`Delete quotation ${form.number}?`)) return;
    await api(`/admin/erp/quotes/${id}`, { method: 'DELETE' });
    nav(`${base}/quotes`);
  }

  const usedSections = new Set(form.sections.map((x) => x.name));
  const pct = (n) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

  const sectionsCard = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Costing</h2>
        <div className="flex flex-wrap gap-2">
          {!template && packages.length > 0 && (
            <select className="min-w-0 max-w-full rounded-md border border-stone-300 bg-white px-2 py-2 text-sm" value="" aria-label="Add a website package" onChange={(e) => addPackage(e.target.value)}>
              <option value="">+ Website package…</option>
              {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(p.total)})</option>)}
            </select>
          )}
          <select className="min-w-0 max-w-full rounded-md border border-stone-300 bg-white px-2 py-2 text-sm" value="" aria-label="Add a section" onChange={(e) => addSection(e.target.value)}>
            <option value="">+ Add section…</option>
            {(rates.sections || []).filter((x) => !usedSections.has(x)).map((x) => <option key={x} value={x}>{x}</option>)}
            <option value="custom">Custom section</option>
          </select>
        </div>
      </div>
      <p className="text-sm text-stone-500">Enter what each thing <em>costs you</em>: crew × days, album types, travel and anything else. The profit margin is added on top to get the client price. Default costs come from the <Link className="underline" to={`${base}/quotes/rates`}>rate card</Link>.</p>
      {form.sections.map((sec, k) => (
        <QuoteSection
          key={sec.id}
          sec={sec}
          index={k}
          count={form.sections.length}
          rates={rates}
          margin={Number(form.margin) || 0}
          money={money}
          onChange={(x) => setSection(sec.id, x)}
          onMove={(dir) => moveSection(k, dir)}
          onRemove={() => (!sec.items.length || window.confirm(`Remove the section "${sec.name}" and its ${sec.items.length} item(s)?`)) && set({ sections: form.sections.filter((x) => x.id !== sec.id) })}
        />
      ))}
      {!form.sections.length && <p className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">Add a section to start costing.</p>}
    </div>
  );

  const pricingCard = (
    <Card title="Price & profit">
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between"><dt className="text-stone-500">Your cost</dt><dd className="tabular-nums">{money(t.cost)}</dd></div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-stone-500"><label htmlFor="q-margin">Profit margin % <span className="block text-[11px] text-stone-400">added on top of cost</span></label></dt>
          <dd><input id="q-margin" type="number" min="0" step="any" className="w-24 rounded border border-stone-300 px-2 py-1 text-right text-sm" value={form.margin} onChange={(e) => set({ margin: e.target.value })} /></dd>
        </div>
        <div className="flex justify-between"><dt className="text-stone-500">Margin amount</dt><dd className="tabular-nums">+ {money(t.markup)}</dd></div>
        <div className="flex justify-between border-t border-stone-200 pt-2 font-medium"><dt>Client price</dt><dd className="tabular-nums">{money(t.subtotal)}</dd></div>
        <div className="flex items-center justify-between gap-2"><dt className="text-stone-500"><label htmlFor="q-disc">Discount</label></dt><dd><input id="q-disc" type="number" min="0" className="w-24 rounded border border-stone-300 px-2 py-1 text-right text-sm" value={form.discount} onChange={(e) => set({ discount: e.target.value })} /></dd></div>
        <div className="flex items-center justify-between gap-2"><dt className="text-stone-500"><label htmlFor="q-tax">GST %</label></dt><dd><input id="q-tax" type="number" min="0" max="100" step="any" className="w-24 rounded border border-stone-300 px-2 py-1 text-right text-sm" value={form.taxRate} onChange={(e) => set({ taxRate: e.target.value })} /></dd></div>
        {t.tax > 0 && <div className="flex justify-between"><dt className="text-stone-500">GST amount</dt><dd className="tabular-nums">{money(t.tax)}</dd></div>}
        <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-semibold"><dt>Client pays</dt><dd className="tabular-nums">{money(t.total)}</dd></div>
      </dl>
      <p className={`mt-4 rounded-md p-3 text-sm ${t.profit < 0 ? 'bg-red-50 text-red-900' : 'bg-emerald-50 text-emerald-900'}`}>
        {t.profit < 0 ? 'Loss' : 'Your profit'}: <strong className="tabular-nums">{money(Math.abs(t.profit))}</strong>
        {t.taxable > 0 && <> ({pct(t.profitPct)} of the price{t.discount > 0 ? ', after discount' : ''})</>}
      </p>
      <Field label="What the client sees" className="mt-4" hint="Costs and your margin are never shown to the client.">
        <select className={inputCls} value={form.clientView} onChange={(e) => set({ clientView: e.target.value })}>
          {CLIENT_VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
      </Field>
    </Card>
  );

  if (template) {
    return (
      <>
        <PageHeader
          title={`${tierLabel(id)} template`}
          subtitle="A fixed starting point for quotations. Pick it when creating a quotation, then adjust anything for that couple."
          actions={
            <>
              <Link to={`${base}/quotes`}><Button variant="secondary">← Quotations</Button></Link>
              {!dirty && <Link to={`${base}/quotes/new?tier=${id}`}><Button variant="secondary">New quotation from this</Button></Link>}
              <Button onClick={() => save()} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save template'}</Button>
            </>
          }
        />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6">
            <Card title="Template">
              <div className="grid gap-4">
                <Field label="Title shown on the quotation"><input className={inputCls} value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder={`${tierLabel(id)} wedding collection`} /></Field>
                <Field label="Notes for the client (optional)"><textarea className={inputCls} rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
              </div>
            </Card>
            {sectionsCard}
          </div>
          <div className="space-y-6">{pricingCard}</div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={isNew ? 'New quotation' : `Quotation ${form.number}`}
        subtitle={form.bookingId ? 'Converted into a booking.' : 'Cost each section, set your margin, then send it, download the PDF or print it.'}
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
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Card title="Package level">
            <p className="mb-3 text-sm text-stone-500">Start from a saved template, or build a custom quotation below.</p>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {QUOTE_TIERS.map((x) => {
                const tpl = tiers.find((y) => y.tier === x.id);
                const active = form.tier === x.id;
                return (
                  <button key={x.id} disabled={!tpl} onClick={() => applyTier(x.id)} className={`rounded-lg border p-3 text-left transition disabled:opacity-40 ${active ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 hover:border-stone-400'}`} aria-pressed={active}>
                    <span className="block text-sm font-semibold">{x.label}</span>
                    <span className={`block text-xs tabular-nums ${active ? 'text-stone-300' : 'text-stone-500'}`}>{tpl ? money(tpl.totals.total) : 'Not set'}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-stone-500">{form.tier ? <>Based on <strong>{tierLabel(form.tier)}</strong>. <button className="underline" onClick={() => set({ tier: '' })}>Mark as custom</button></> : 'Custom quotation.'}</span>
              <select className="min-w-0 max-w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm" value="" aria-label="Save as a template" onChange={(e) => saveAsTier(e.target.value)}>
                <option value="">Save as template…</option>
                {QUOTE_TIERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </div>
          </Card>
          <Card title="Client">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {['name', 'phone', 'email', 'address'].map((k) => (
                <Field key={k} label={{ name: 'Client name', phone: 'Phone', email: 'Email', address: 'Address' }[k]}>
                  <input className={inputCls} value={form.client[k]} onChange={(e) => set({ client: { ...form.client, [k]: e.target.value } })} />
                </Field>
              ))}
            </div>
          </Card>
          {sectionsCard}
          <Card title="Notes & terms">
            <div className="grid gap-4">
              <Field label="Notes for the client"><textarea className={inputCls} rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
              <Field label="Terms & conditions" hint="Default terms come from Site text, contact & SEO → Business."><textarea className={inputCls} rows={5} value={form.terms} onChange={(e) => set({ terms: e.target.value })} /></Field>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {pricingCard}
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
        </div>
      </div>
    </>
  );
}
