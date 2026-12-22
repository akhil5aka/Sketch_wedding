import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { ERP, LEAD_SOURCES } from '../../shared/erp';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import { uid } from '../components/placement';
import { ShareBox, StatusBadge, plural, addDays, relative, shortDate, todayStr, useMe, useMoney } from '../erp/util';

const blank = () => ({ title: '', client: { name: '', phone: '', email: '', address: '' }, status: 'booked', packageName: '', amount: 0, events: [{ id: uid(), name: 'Wedding', date: '', time: '', venue: '', crew: '' }], deliverables: [], notes: '', source: '' });
const cell = 'rounded border border-stone-300 px-2 py-1.5 text-sm w-full';

export default function BookingEditor({ base }) {
  const { id } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const money = useMoney();
  const [form, setForm] = useState(isNew ? blank : null);
  const [saved, setSaved] = useState(null);
  const [tx, setTx] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [busy, setBusy] = useState(false);
  const me = useMe();
  const owner = me.role === 'owner';
  const [galleries, setGalleries] = useState([]);
  const [pay, setPay] = useState({ amount: '', date: todayStr(), method: 'UPI', note: '', type: 'income', category: 'Booking payment' });

  useEffect(() => {
    if (isNew) {
      const enquiryId = params.get('enquiry');
      if (enquiryId)
        api('/admin/enquiries').then((list) => {
          const e = list.find((x) => x.id === enquiryId);
          if (e) setForm((f) => ({ ...f, enquiryId, source: e.channel === 'Not recorded' ? '' : e.channel, title: `${e.name} Wedding`, client: { name: e.name, phone: e.phone, email: e.email, address: '' }, events: [{ id: uid(), name: 'Wedding', date: e.eventDate, time: '', venue: e.location, crew: '' }], notes: e.message }));
        });
      return;
    }
    api(`/admin/erp/bookings/${id}`).then((b) => { setForm(b); setSaved(b); }).catch((e) => toast(e.message, 'error'));
    if (owner) api('/admin/erp/transactions').then((all) => setTx(all.filter((t) => t.bookingId === id).sort((a, b) => b.date.localeCompare(a.date))));
    api('/admin/galleries').then((all) => setGalleries(all.filter((g) => g.bookingId === id)));
    api('/admin/erp/tasks').then((all) => setTasks(all.filter((t) => t.bookingId === id)));
  }, [id, isNew, params, toast, owner]);

  const pick = (b) => b && { title: b.title, client: b.client, status: b.status, packageName: b.packageName, amount: b.amount, events: b.events, deliverables: b.deliverables, notes: b.notes, source: b.source || '' };
  const editable = pick(form);
  const savedEditable = pick(saved);
  const dirty = isNew || JSON.stringify(editable) !== JSON.stringify(savedEditable);
  useUnsavedWarning(dirty && !!form);
  if (!form) return <p className="text-sm text-stone-500">Loading…</p>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setClient = (k) => (e) => set({ client: { ...form.client, [k]: e.target.value } });
  const rowSet = (key, rid, patch) => set({ [key]: form[key].map((x) => (x.id === rid ? { ...x, ...patch } : x)) });
  const rowDel = (key, rid) => set({ [key]: form[key].filter((x) => x.id !== rid) });
  const lastEvent = form.events.map((e) => e.date).filter(Boolean).sort().at(-1);

  async function save() {
    setBusy(true);
    try {
      const body = { ...form, enquiryId: form.enquiryId || null, quoteId: form.quoteId || null };
      const b = isNew ? await api('/admin/erp/bookings', { method: 'POST', body }) : await api(`/admin/erp/bookings/${id}`, { method: 'PUT', body });
      setForm(b);
      setSaved(b);
      toast('Booking saved');
      if (isNew) nav(`${base}/bookings/${b.id}`, { replace: true });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete booking ${form.code} (${form.title})? Payments and tasks are kept but unlinked.`)) return;
    await api(`/admin/erp/bookings/${id}`, { method: 'DELETE' });
    toast('Booking deleted');
    nav(`${base}/bookings`);
  }

  async function addPayment(e) {
    e.preventDefault();
    try {
      const t = await api('/admin/erp/transactions', { method: 'POST', body: { ...pay, bookingId: id } });
      setTx((l) => [t, ...l]);
      setPay((p) => ({ ...p, amount: '', note: '' }));
      const b = await api(`/admin/erp/bookings/${id}`);
      setForm((f) => ({ ...f, paid: b.paid, balance: b.balance, spent: b.spent }));
      toast(pay.type === 'income' ? 'Payment recorded' : 'Expense recorded');
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  async function delTx(t) {
    if (!window.confirm(`Delete this ${t.type} of ${money(t.amount)}?`)) return;
    await api(`/admin/erp/transactions/${t.id}`, { method: 'DELETE' });
    setTx((l) => l.filter((x) => x.id !== t.id));
    const b = await api(`/admin/erp/bookings/${id}`);
    setForm((f) => ({ ...f, paid: b.paid, balance: b.balance, spent: b.spent }));
  }
  async function makePortal() {
    const r = await api(`/admin/erp/bookings/${id}/portal`, { method: 'POST' });
    setForm((f) => ({ ...f, portalToken: r.portalToken }));
    setSaved((f) => ({ ...f, portalToken: r.portalToken }));
  }
  async function newGallery() {
    const g = await api('/admin/galleries', { method: 'POST', body: { bookingId: id } });
    nav(`${base}/galleries/${g.id}`);
  }
  async function addTask(title) {
    const t = await api('/admin/erp/tasks', { method: 'POST', body: { title, bookingId: id, dueDate: '' } });
    setTasks((l) => [...l, t]);
  }

  const paid = form.paid || 0;
  return (
    <>
      <PageHeader
        title={isNew ? 'New booking' : form.title}
        subtitle={isNew ? 'Add the client, their event dates and what you will deliver.' : `${form.code} · created ${shortDate(form.createdAt?.slice(0, 10))}`}
        actions={
          <>
            {!isNew && form.quoteId && <Link to={`${base}/quotes/${form.quoteId}`}><Button variant="ghost">View quotation</Button></Link>}
            {!isNew && <Button variant="danger" onClick={remove}>Delete</Button>}
            <Button onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card title="Client & package">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Booking name"><input className={inputCls} value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Anna & Rahul Wedding" /></Field>
              <Field label="Status">
                <select className={inputCls} value={form.status} onChange={(e) => set({ status: e.target.value })}>{ERP.bookingStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
              </Field>
              <Field label="Client name"><input className={inputCls} value={form.client.name} onChange={setClient('name')} /></Field>
              <Field label="Phone / WhatsApp"><input className={inputCls} value={form.client.phone} onChange={setClient('phone')} /></Field>
              <Field label="Email"><input className={inputCls} value={form.client.email} onChange={setClient('email')} /></Field>
              <Field label="Address"><input className={inputCls} value={form.client.address} onChange={setClient('address')} /></Field>
              <Field label="Package"><input className={inputCls} value={form.packageName} onChange={(e) => set({ packageName: e.target.value })} placeholder="Wedding + reception, photo & film" /></Field>
              <Field label="Agreed amount (total)"><input type="number" min="0" className={inputCls} value={form.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
              <Field label="How they found you" hint="For the “where do bookings come from” report on Enquiries.">
                <select className={inputCls} value={form.source || ''} onChange={(e) => set({ source: e.target.value })}>
                  <option value="">Not recorded</option>
                  {[...new Set([...LEAD_SOURCES, form.source].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}
                </select>
              </Field>
            </div>
          </Card>

          <Card title="Event dates" actions={<Button variant="secondary" onClick={() => set({ events: [...form.events, { id: uid(), name: '', date: '', time: '', venue: '', crew: '' }] })}>+ Add event</Button>}>
            <div className="space-y-2">
              {form.events.map((e) => (
                <div key={e.id} className="grid grid-cols-1 gap-2 sm:grid-cols-[1.1fr_1fr_0.7fr_1.4fr_1.1fr_auto]">
                  <input className={cell} list="event-names" placeholder="Event" value={e.name} onChange={(x) => rowSet('events', e.id, { name: x.target.value })} />
                  <input type="date" className={cell} value={e.date} onChange={(x) => rowSet('events', e.id, { date: x.target.value })} />
                  <input type="time" className={cell} value={e.time} onChange={(x) => rowSet('events', e.id, { time: x.target.value })} />
                  <input className={cell} placeholder="Venue" value={e.venue} onChange={(x) => rowSet('events', e.id, { venue: x.target.value })} />
                  <input className={cell} placeholder="Crew (e.g. Ravi, Anu)" title="Team members on this shoot: they see it under My work and get a reminder" value={e.crew || ''} onChange={(x) => rowSet('events', e.id, { crew: x.target.value })} />
                  <Button variant="ghost" onClick={() => rowDel('events', e.id)} aria-label="Remove event">✕</Button>
                </div>
              ))}
              {!form.events.length && <p className="text-sm text-stone-500">No dates yet.</p>}
              {form.events.length > 0 && <p className="text-xs text-stone-500">Crew: names of team members on each shoot (as on the Team page). They see it in My work and you get a WhatsApp reminder for them the day before.</p>}
              <datalist id="event-names">{ERP.eventNames.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
          </Card>

          <Card
            title="Deliverables (what you promised)"
            actions={
              <>
                {!form.deliverables.length && (
                  <Button variant="secondary" onClick={() => set({ deliverables: ERP.defaultDeliverables.map(({ title, days }) => ({ id: uid(), title, dueDate: lastEvent ? addDays(lastEvent, days) : '', status: 'pending', assignee: '', notes: '' })) })}>
                    + Add standard set
                  </Button>
                )}
                <Button variant="secondary" onClick={() => set({ deliverables: [...form.deliverables, { id: uid(), title: '', dueDate: '', status: 'pending', assignee: '', notes: '' }] })}>+ Add</Button>
              </>
            }
          >
            <div className="space-y-2">
              {form.deliverables.map((d) => {
                const late = d.status !== 'delivered' && d.dueDate && d.dueDate < todayStr();
                return (
                  <div key={d.id} className={`grid gap-2 rounded-md p-2 sm:grid-cols-[1.6fr_1fr_1fr_1fr_auto] ${late ? 'bg-red-50' : d.status === 'delivered' ? 'bg-emerald-50/60' : ''}`}>
                    <input className={cell} placeholder="e.g. Highlight film" value={d.title} onChange={(x) => rowSet('deliverables', d.id, { title: x.target.value })} />
                    <div>
                      <input type="date" className={cell} value={d.dueDate} onChange={(x) => rowSet('deliverables', d.id, { dueDate: x.target.value })} />
                      {d.dueDate && d.status !== 'delivered' && <p className={`mt-0.5 text-[11px] ${late ? 'text-red-700' : 'text-stone-500'}`}>{relative(d.dueDate)}</p>}
                    </div>
                    <select className={cell} value={d.status} onChange={(x) => rowSet('deliverables', d.id, { status: x.target.value })}>{ERP.deliverableStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                    <input className={cell} placeholder="Assigned to" value={d.assignee} onChange={(x) => rowSet('deliverables', d.id, { assignee: x.target.value })} />
                    <Button variant="ghost" onClick={() => rowDel('deliverables', d.id)} aria-label="Remove deliverable">✕</Button>
                  </div>
                );
              })}
              {!form.deliverables.length && <p className="text-sm text-stone-500">Nothing promised yet. Add the standard set (photos, highlight film, full film, album), dated from the last event.</p>}
            </div>
          </Card>

          <Card title="Notes">
            <textarea className={inputCls} rows={5} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Family contacts, shot list, special requests…" />
          </Card>
        </div>

        <div className="space-y-6">
          {!isNew && (
            <Card title="Client page">
              {form.portalToken ? (
                <ShareBox
                  url={`${window.location.origin}/client/${form.portalToken}`}
                  phone={form.client.phone}
                  email={form.client.email}
                  subject={`Your booking with us: ${form.title}`}
                  message={`Hi ${form.client.name.split(/\s|&/)[0] || ''}! Here's your booking page with your dates, payments, invoice and (later) your photos:`}
                />
              ) : (
                <div className="space-y-2 text-sm text-stone-600">
                  <p>A private page for the couple: their dates, progress, payments (UPI / online), invoice and receipts, photo galleries and a review form.</p>
                  <Button variant="secondary" onClick={makePortal}>Create client link</Button>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
                {form.amount > 0 && <a href={`/api/admin/erp/bookings/${id}/invoice`} onClick={(e) => dirty && e.preventDefault()}><Button variant="secondary" disabled={dirty}>Invoice PDF{form.invoiceNumber ? ` (${form.invoiceNumber})` : ''}</Button></a>}
              </div>
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="mb-2 text-sm font-medium">Photo galleries</p>
                <ul className="mb-2 space-y-1 text-sm">
                  {galleries.map((g) => <li key={g.id}><Link className="text-sky-700 hover:underline" to={`${base}/galleries/${g.id}`}>{g.title}</Link> <span className="text-stone-500">· {plural(g.photoCount, 'photo')}{g.published ? '' : ' · draft'}{g.favourites.length ? ` · ♥ ${g.favourites.length}` : ''}</span></li>)}
                </ul>
                <Button variant="ghost" className="!px-0" onClick={newGallery}>+ New gallery for this booking</Button>
              </div>
            </Card>
          )}
          {!isNew && owner && (
            <>
              <Card title="Payments">
                <div className="mb-4 space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-stone-500">Agreed</span><span className="tabular-nums">{money(form.amount)}</span></div>
                  <div className="flex justify-between"><span className="text-stone-500">Received</span><span className="tabular-nums text-emerald-700">{money(paid)}</span></div>
                  <div className="flex justify-between border-t border-stone-100 pt-1 font-semibold"><span>Balance due</span><span className="tabular-nums">{money(form.balance)}</span></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, form.amount ? (paid / form.amount) * 100 : 0)}%` }} /></div>
                  {form.spent > 0 && <div className="flex justify-between pt-2 text-xs text-stone-500"><span>Expenses on this booking</span><span className="tabular-nums">{money(form.spent)}</span></div>}
                </div>
                <form onSubmit={addPayment} className="grid grid-cols-2 gap-2 border-t border-stone-100 pt-4">
                  <select className={cell} value={pay.type} onChange={(e) => setPay({ ...pay, type: e.target.value, category: e.target.value === 'income' ? 'Booking payment' : 'Travel' })}>
                    <option value="income">Payment in</option><option value="expense">Expense</option>
                  </select>
                  <input className={cell} type="number" min="1" step="any" required placeholder="Amount" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
                  <input className={cell} type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} />
                  {pay.type === 'income' ? (
                    <select className={cell} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{ERP.paymentMethods.map((m) => <option key={m}>{m}</option>)}</select>
                  ) : (
                    <select className={cell} value={pay.category} onChange={(e) => setPay({ ...pay, category: e.target.value })}>{ERP.expenseCategories.map((m) => <option key={m}>{m}</option>)}</select>
                  )}
                  <input className={`${cell} col-span-2`} placeholder="Note (optional)" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
                  <Button type="submit" className="col-span-2">{pay.type === 'income' ? 'Record payment' : 'Record expense'}</Button>
                </form>
                <ul className="mt-4 divide-y divide-stone-100 text-sm">
                  {tx.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                      <span><span className={t.type === 'income' ? 'text-emerald-700' : 'text-red-700'}>{t.type === 'income' ? '+' : '−'}{money(t.amount)}</span> <span className="text-xs text-stone-500">{shortDate(t.date)} · {t.type === 'income' ? t.method : t.category}{t.note ? ` · ${t.note}` : ''}</span></span>
                      <span className="flex shrink-0 gap-3">
                        {t.type === 'income' && <a className="text-xs text-sky-700 hover:underline" href={`/api/admin/erp/transactions/${t.id}/receipt`}>Receipt</a>}
                        <button className="text-xs text-stone-400 hover:text-red-700" onClick={() => delTx(t)}>Delete</button>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
          {!isNew && (
            <>
              <Card title="Tasks">
                <ul className="mb-3 space-y-1 text-sm">
                  {tasks.map((t) => <li key={t.id} className={t.status === 'done' ? 'text-stone-400 line-through' : ''}>• {t.title}{t.dueDate ? <span className="text-xs text-stone-500"> · {relative(t.dueDate)}</span> : ''}</li>)}
                  {!tasks.length && <li className="text-stone-500">No tasks linked.</li>}
                </ul>
                <form onSubmit={(e) => { e.preventDefault(); const v = e.currentTarget.task.value.trim(); if (v) { addTask(v); e.currentTarget.reset(); } }} className="flex gap-2">
                  <input name="task" className={cell} placeholder="Quick task, e.g. Send album proofs" />
                  <Button type="submit" variant="secondary">Add</Button>
                </form>
              </Card>
            </>
          )}
          {!isNew && (
            <Card title="Summary">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-stone-500">Status</dt><dd><StatusBadge list="bookingStatuses" value={saved?.status} /></dd></div>
                <div className="flex justify-between"><dt className="text-stone-500">First event</dt><dd>{shortDate(form.firstDate)}</dd></div>
                <div className="flex justify-between"><dt className="text-stone-500">Open deliverables</dt><dd>{form.deliverables.filter((d) => d.status !== 'delivered').length}</dd></div>
              </dl>
            </Card>
          )}
          {isNew && <p className="text-sm text-stone-500">Save the booking to record payments and tasks.</p>}
        </div>
      </div>
    </>
  );
}
