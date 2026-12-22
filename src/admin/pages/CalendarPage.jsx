import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { Button, Card, PageHeader, useToast } from '../ui';
import { addDays, shortDate, todayStr } from '../erp/util';

const KINDS = {
  shoot: { label: 'Shoot / event', chip: 'bg-rose-100 text-rose-900 border-rose-200' },
  delivery: { label: 'Delivery due', chip: 'bg-sky-100 text-sky-900 border-sky-200' },
  task: { label: 'Task due', chip: 'bg-violet-100 text-violet-900 border-violet-200' },
  event: { label: 'Appointment', chip: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
  quote: { label: 'Quote expires', chip: 'bg-stone-100 text-stone-700 border-stone-200' },
};
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ym = (d) => d.slice(0, 7);

function gridDays(month) {
  const first = new Date(month + '-01T00:00:00');
  const offset = (first.getDay() + 6) % 7; // Monday first
  const start = addDays(month + '-01', -offset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export default function CalendarPage({ base }) {
  const toast = useToast();
  const [month, setMonth] = useState(ym(todayStr()));
  const [day, setDay] = useState(todayStr());
  const [form, setForm] = useState({ title: '', time: '', notes: '' });
  const days = useMemo(() => gridDays(month), [month]);
  const { data, reload } = useApi(`/admin/erp/calendar?from=${days[0]}&to=${days[41]}`);
  const byDay = useMemo(() => {
    const m = {};
    for (const it of data || []) (m[it.date] ||= []).push(it);
    return m;
  }, [data]);
  const shift = (n) => {
    const d = new Date(month + '-01T00:00:00');
    d.setMonth(d.getMonth() + n);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const linkFor = (it) => (it.bookingId ? `${base}/bookings/${it.bookingId}` : it.taskId ? `${base}/tasks` : it.quoteId ? `${base}/quotes/${it.quoteId}` : null);

  async function addEvent(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    await api('/admin/erp/events', { method: 'POST', body: { ...form, date: day } });
    setForm({ title: '', time: '', notes: '' });
    toast('Added to calendar');
    reload();
  }
  async function delEvent(it) {
    if (!window.confirm(`Delete “${it.title}”?`)) return;
    await api(`/admin/erp/events/${it.eventId}`, { method: 'DELETE' });
    reload();
  }

  const t0 = todayStr();
  const selected = byDay[day] || [];
  const label = new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader title="Calendar" subtitle="Shoots, delivery deadlines, task due dates, quotation expiry and your own appointments, all in one place." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <Card
          title={label}
          actions={<><Button variant="secondary" onClick={() => shift(-1)} aria-label="Previous month">‹</Button><Button variant="secondary" onClick={() => { setMonth(ym(t0)); setDay(t0); }}>Today</Button><Button variant="secondary" onClick={() => shift(1)} aria-label="Next month">›</Button></>}
        >
          <div className="mb-3 flex flex-wrap gap-3 text-xs">
            {Object.entries(KINDS).map(([k, v]) => <span key={k} className={`rounded border px-1.5 py-0.5 ${v.chip}`}>{v.label}</span>)}
          </div>
          <div className="grid grid-cols-7 border-l border-t border-stone-200 text-sm">
            {WEEKDAYS.map((w) => <div key={w} className="border-b border-r border-stone-200 bg-stone-50 px-2 py-1.5 text-xs font-medium text-stone-500">{w}</div>)}
            {days.map((d) => {
              const items = byDay[d] || [];
              const inMonth = ym(d) === month;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDay(d)}
                  className={`min-h-[96px] border-b border-r border-stone-200 p-1.5 text-left align-top transition ${inMonth ? 'bg-white' : 'bg-stone-50 text-stone-400'} ${day === d ? 'ring-2 ring-inset ring-stone-900' : 'hover:bg-stone-50'}`}
                >
                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${d === t0 ? 'bg-stone-900 text-white' : ''}`}>{Number(d.slice(8))}</span>
                  <div className="mt-1 space-y-0.5">
                    {items.slice(0, 3).map((it) => (
                      <p key={it.kind + it.id} className={`truncate rounded border px-1 text-[11px] leading-4 ${KINDS[it.kind].chip} ${it.done ? 'line-through opacity-60' : ''}`}>{it.time ? `${it.time} ` : ''}{it.title}</p>
                    ))}
                    {items.length > 3 && <p className="px-1 text-[11px] text-stone-500">+{items.length - 3} more</p>}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
        <div className="space-y-6">
          <Card title={new Date(day + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}>
            <ul className="space-y-2">
              {selected.map((it) => {
                const href = linkFor(it);
                return (
                  <li key={it.kind + it.id} className={`rounded-md border px-3 py-2 text-sm ${KINDS[it.kind].chip}`}>
                    <p className="text-[11px] uppercase tracking-wide opacity-70">{KINDS[it.kind].label}{it.time ? ` · ${it.time}` : ''}</p>
                    {href ? <Link to={href} className="font-medium hover:underline">{it.title}</Link> : <p className="font-medium">{it.title}</p>}
                    {it.detail && <p className="text-xs opacity-80">{it.detail}</p>}
                    {it.kind === 'event' && <button className="mt-1 text-xs underline opacity-70" onClick={() => delEvent(it)}>Delete</button>}
                  </li>
                );
              })}
              {!selected.length && <p className="text-sm text-stone-500">Nothing on {shortDate(day)}.</p>}
            </ul>
          </Card>
          <Card title="Add appointment">
            <form onSubmit={addEvent} className="grid gap-2">
              <input className="rounded border border-stone-300 px-2 py-1.5 text-sm" placeholder="e.g. Client meeting: Anna & Rahul" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <input type="time" className="rounded border border-stone-300 px-2 py-1.5 text-sm" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
              <input className="rounded border border-stone-300 px-2 py-1.5 text-sm" placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              <Button type="submit">Add on {shortDate(day)}</Button>
              <p className="text-xs text-stone-500">Shoots come from booking event dates, deliveries from booking deliverables, and tasks from the Tasks board.</p>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
