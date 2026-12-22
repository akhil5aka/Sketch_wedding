import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { ERP } from '../../shared/erp';
import { Button, Card, PageHeader, Segmented, useToast } from '../ui';
import { BookingSelect, Stat, shortDate, todayStr, useBookingOptions, useBusiness, useMoney } from '../erp/util';
import MonthlyChart from '../erp/MonthlyChart';

const cell = 'rounded border border-stone-300 px-2 py-1.5 text-sm';

export default function FinancePage({ base }) {
  const toast = useToast();
  const money = useMoney();
  const { currency } = useBusiness();
  const compact = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const [year, setYear] = useState(new Date().getFullYear());
  const summary = useApi(`/admin/erp/finance?year=${year}`);
  const txs = useApi('/admin/erp/transactions');
  const bookings = useBookingOptions();
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState({ type: 'income', amount: '', date: todayStr(), category: 'Booking payment', method: 'UPI', bookingId: null, note: '' });

  const s = summary.data;
  const rows = (txs.data || []).filter((t) => t.date.startsWith(String(year)) && (filter === 'all' || t.type === filter)).sort((a, b) => b.date.localeCompare(a.date));
  const bookingName = (id) => bookings.find((b) => b.id === id)?.title;
  const reload = () => { summary.reload(); txs.reload(); };

  async function add(e) {
    e.preventDefault();
    try {
      await api('/admin/erp/transactions', { method: 'POST', body: form });
      setForm((f) => ({ ...f, amount: '', note: '' }));
      toast(form.type === 'income' ? 'Income recorded' : 'Expense recorded');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  async function del(t) {
    if (!window.confirm(`Delete this ${t.type} of ${money(t.amount)}?`)) return;
    await api(`/admin/erp/transactions/${t.id}`, { method: 'DELETE' });
    reload();
  }
  const exportCsv = () => {
    const lines = [['Date', 'Type', 'Category', 'Method', 'Amount', 'Booking', 'Note'], ...rows.map((t) => [t.date, t.type, t.category, t.method, t.amount, bookingName(t.bookingId) || '', t.note])];
    const csv = lines.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `transactions-${year}.csv`;
    a.click();
  };

  return (
    <>
      <PageHeader
        title="Finance"
        subtitle="Money in and out, profit, and what clients still owe you."
        actions={s && <select className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm" value={year} onChange={(e) => setYear(Number(e.target.value))}>{s.years.map((y) => <option key={y}>{y}</option>)}</select>}
      />
      <ClientPayments base={base} money={money} onChange={reload} />
      {s && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={`Income ${year}`} value={money(s.income)} />
            <Stat label={`Expenses ${year}`} value={money(s.expense)} />
            <Stat label="Profit" value={money(s.profit)} tone={s.profit < 0 ? 'red' : 'green'} sub={s.income ? `${Math.round((s.profit / s.income) * 100)}% margin` : undefined} />
            <Stat label="Outstanding from clients" value={money(s.outstanding)} sub={`${s.receivables.length} booking${s.receivables.length === 1 ? '' : 's'} with a balance`} />
          </div>
          <Card title={`Month by month · ${year}`} className="mb-6">
            <MonthlyChart months={s.months} money={money} compact={compact} />
          </Card>
        </>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="Transactions" actions={<><Segmented value={filter} onChange={setFilter} options={[['all', 'All'], ['income', 'Income'], ['expense', 'Expenses']]} /><Button variant="secondary" onClick={exportCsv} disabled={!rows.length}>Export CSV</Button></>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-2">Date</th><th className="py-2">Category</th><th className="py-2">Booking / note</th><th className="py-2 text-right">Amount</th><th /></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap py-2">{shortDate(t.date)}</td>
                    <td className="py-2">{t.category}{t.method ? <span className="text-xs text-stone-500"> · {t.method}</span> : ''}</td>
                    <td className="py-2 text-stone-600">{t.bookingId ? <Link className="hover:underline" to={`${base}/bookings/${t.bookingId}`}>{bookingName(t.bookingId)}</Link> : ''}{t.note ? <span className="block text-xs">{t.note}</span> : ''}</td>
                    <td className={`whitespace-nowrap py-2 text-right tabular-nums ${t.type === 'income' ? 'text-emerald-700' : 'text-red-700'}`}>{t.type === 'income' ? '+' : '−'}{money(t.amount)}</td>
                    <td className="whitespace-nowrap py-2 pl-2 text-right">{t.type === 'income' && <a className="mr-3 text-xs text-sky-700 hover:underline" href={`/api/admin/erp/transactions/${t.id}/receipt`} title={t.receiptNo}>Receipt</a>}<button className="text-xs text-stone-400 hover:text-red-700" onClick={() => del(t)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="py-8 text-center text-sm text-stone-500">No transactions in {year}.</p>}
          </div>
        </Card>
        <div className="space-y-6">
          <Card title="Record income or expense">
            <form onSubmit={add} className="grid grid-cols-2 gap-2">
              <Segmented value={form.type} onChange={(type) => setForm({ ...form, type, category: type === 'income' ? 'Booking payment' : 'Travel' })} options={[['income', '+ Money in'], ['expense', '− Money out']]} />
              <span />
              <input className={cell} type="number" min="1" step="any" required placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              <input className={cell} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <input className={cell} list="tx-categories" placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              <select className={cell} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{ERP.paymentMethods.map((m) => <option key={m}>{m}</option>)}</select>
              <BookingSelect className={`${cell} col-span-2`} value={form.bookingId} onChange={(bookingId) => setForm({ ...form, bookingId })} />
              <input className={`${cell} col-span-2`} placeholder="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              <Button type="submit" className="col-span-2">Save</Button>
              <datalist id="tx-categories">{(form.type === 'income' ? ERP.incomeCategories : ERP.expenseCategories).map((c) => <option key={c} value={c} />)}</datalist>
            </form>
          </Card>
          {s?.receivables.length > 0 && (
            <Card title="Clients who owe you">
              <ul className="divide-y divide-stone-100 text-sm">
                {s.receivables.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                    <Link to={`${base}/bookings/${r.id}`} className="min-w-0 hover:underline"><span className="block truncate">{r.title}</span><span className="text-xs text-stone-500">paid {money(r.paid)} of {money(r.amount)}</span></Link>
                    <span className="whitespace-nowrap font-medium tabular-nums text-amber-800">{money(r.balance)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {s?.categories.length > 0 && (
            <Card title={`By category · ${year}`}>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-stone-100">
                  {s.categories.map((c) => <tr key={c.type + c.category}><td className="py-1.5">{c.category}</td><td className="py-1.5 text-xs text-stone-500">{c.type === 'income' ? 'income' : 'expense'}</td><td className="py-1.5 text-right tabular-nums">{money(c.amount)}</td></tr>)}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

// Payments couples reported on their booking page (UPI), waiting for a check.
function ClientPayments({ base, money, onChange }) {
  const { data, setData } = useApi('/admin/erp/claims');
  const toast = useToast();
  const pending = (data || []).filter((c) => c.status === 'pending');
  if (!pending.length) return null;
  async function act(c, action) {
    if (action === 'reject' && !window.confirm(`Reject the ${money(c.amount)} payment reported for ${c.booking}? (Only if it never arrived.)`)) return;
    const out = await api(`/admin/erp/claims/${c.id}/${action}`, { method: 'POST', body: {} });
    setData((l) => l.map((x) => (x.id === c.id ? out : x)));
    toast(action === 'confirm' ? 'Payment recorded, receipt ready' : 'Rejected');
    onChange();
  }
  return (
    <Card title={`Client payments to confirm (${pending.length})`} className="mb-6 border-amber-300">
      <p className="mb-3 text-sm text-stone-600">Couples told you they paid by UPI. Check your bank or UPI app, then confirm: the payment is recorded and their receipt appears on their page.</p>
      <ul className="divide-y divide-stone-100 text-sm">
        {pending.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              <strong className="tabular-nums">{money(c.amount)}</strong> · <Link className="hover:underline" to={`${base}/bookings/${c.bookingId}`}>{c.booking}</Link>
              <span className="block text-xs text-stone-500">{shortDate(c.date)} · {c.method}{c.reference ? ` · ref ${c.reference}` : ' · no reference given'}</span>
            </span>
            <span className="flex gap-2"><Button onClick={() => act(c, 'confirm')}>Confirm received</Button><Button variant="ghost" onClick={() => act(c, 'reject')}>Not received</Button></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
