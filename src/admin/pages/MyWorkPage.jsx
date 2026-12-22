import { api, useApi } from '../../lib/api';
import { Badge, Card, PageHeader, useToast } from '../ui';
import { relative, shortDate } from '../erp/util';

export default function MyWorkPage() {
  const { data, setData } = useApi('/admin/my-work');
  const toast = useToast();
  if (!data) return <p className="text-sm text-stone-500">Loading…</p>;

  async function setTask(t, status) {
    await api(`/admin/my-work/tasks/${t.id}`, { method: 'PATCH', body: { status } });
    setData((d) => ({ ...d, tasks: status === 'done' ? d.tasks.filter((x) => x.id !== t.id) : d.tasks.map((x) => (x.id === t.id ? { ...x, status } : x)) }));
    toast(status === 'done' ? 'Task done ✓' : 'Updated');
  }
  async function setDeliverable(x, status) {
    await api(`/admin/my-work/deliverables/${x.bookingId}/${x.id}`, { method: 'PATCH', body: { status } });
    setData((d) => ({ ...d, deliverables: status === 'delivered' ? d.deliverables.filter((y) => y.id !== x.id) : d.deliverables.map((y) => (y.id === x.id ? { ...y, status } : y)) }));
    toast(status === 'delivered' ? 'Marked delivered ✓' : 'Updated');
  }
  const sel = 'rounded border border-stone-300 px-2 py-1 text-sm';

  return (
    <>
      <PageHeader title={`Hi ${data.name}`} subtitle="Your shoots, edits and tasks. Update the status as you go; the studio sees it straight away." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title={`Upcoming shoots (${data.shoots.length})`}>
          <ul className="divide-y divide-stone-100 text-sm">
            {data.shoots.map((s) => (
              <li key={s.id} className="py-3">
                <p className="font-medium">{s.name}: {s.booking}</p>
                <p className="text-stone-500">{shortDate(s.date)}{s.time && ` · ${s.time}`} · {relative(s.date)}</p>
                {s.venue && <p className="text-stone-500">{s.venue}</p>}
                {s.crew && <p className="text-xs text-stone-400">Crew: {s.crew}</p>}
              </li>
            ))}
            {!data.shoots.length && <li className="py-3 text-stone-500">No shoots assigned to you.</li>}
          </ul>
        </Card>
        <Card title={`Edits to deliver (${data.deliverables.length})`}>
          <ul className="divide-y divide-stone-100 text-sm">
            {data.deliverables.map((x) => {
              const late = x.dueDate && x.dueDate < new Date().toISOString().slice(0, 10);
              return (
                <li key={x.id} className="py-3">
                  <p className="font-medium">{x.title}</p>
                  <p className="text-stone-500">{x.booking}{x.dueDate && <> · <span className={late ? 'font-medium text-red-700' : ''}>{relative(x.dueDate)}</span></>}</p>
                  <select className={`${sel} mt-1.5`} value={x.status} onChange={(e) => setDeliverable(x, e.target.value)}>{data.statuses.deliverable.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                </li>
              );
            })}
            {!data.deliverables.length && <li className="py-3 text-stone-500">Nothing assigned to you.</li>}
          </ul>
        </Card>
        <Card title={`Tasks (${data.tasks.length})`}>
          <ul className="divide-y divide-stone-100 text-sm">
            {data.tasks.map((t) => (
              <li key={t.id} className="py-3">
                <p className="font-medium">{t.title} {t.priority === 'high' && <Badge tone="red">high</Badge>}</p>
                <p className="text-stone-500">{[t.booking, t.dueDate && relative(t.dueDate)].filter(Boolean).join(' · ')}</p>
                {t.notes && <p className="mt-1 whitespace-pre-line text-xs text-stone-500">{t.notes}</p>}
                <select className={`${sel} mt-1.5`} value={t.status} onChange={(e) => setTask(t, e.target.value)}>{data.statuses.task.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
              </li>
            ))}
            {!data.tasks.length && <li className="py-3 text-stone-500">No open tasks.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
