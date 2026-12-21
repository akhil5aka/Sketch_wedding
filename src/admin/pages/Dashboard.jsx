import { Link } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { Badge, Card, PageHeader } from '../ui';
import { relative, shortDate, Stat, useMoney } from '../erp/util';

export default function Dashboard({ base }) {
  const { data } = useApi('/admin/stats');
  const { data: o } = useApi('/admin/erp/overview');
  const money = useMoney();
  const hour = new Date().getHours();

  return (
    <>
      <PageHeader title={hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'} subtitle="What's coming up, what's due, and how the month is going." />
      {o && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Income this month" value={money(o.monthIncome)} sub={`Expenses ${money(o.monthExpense)}`} />
          <Stat label="Outstanding from clients" value={money(o.outstanding)} />
          <Stat label="Deliveries due in 14 days" value={o.deliveries.length} tone={o.deliveries.some((d) => d.overdue) ? 'red' : undefined} sub={o.deliveries.some((d) => d.overdue) ? `${o.deliveries.filter((d) => d.overdue).length} overdue` : undefined} />
          <Stat label="Unread enquiries" value={data?.unread ?? '—'} sub={o.openQuotes ? `${o.openQuotes} quotation${o.openQuotes > 1 ? 's' : ''} awaiting reply` : undefined} />
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Upcoming shoots · 30 days" actions={<Link to={`${base}/calendar`} className="text-sm text-stone-600 hover:underline">Calendar</Link>}>
          <ul className="divide-y divide-stone-100 text-sm">
            {o?.shoots.map((s, i) => (
              <li key={i} className="py-2.5">
                <Link to={`${base}/bookings/${s.bookingId}`} className="font-medium hover:underline">{s.title}</Link>
                <p className="text-xs text-stone-500">{shortDate(s.date)}{s.time ? ` · ${s.time}` : ''} · {relative(s.date)}{s.venue ? ` · ${s.venue}` : ''}</p>
              </li>
            ))}
            {o && !o.shoots.length && <li className="py-2 text-stone-500">No shoots in the next 30 days.</li>}
          </ul>
        </Card>
        <Card title="Deliveries due" actions={<Link to={`${base}/deliveries`} className="text-sm text-stone-600 hover:underline">All</Link>}>
          <ul className="divide-y divide-stone-100 text-sm">
            {o?.deliveries.map((d) => (
              <li key={d.bookingId + d.id} className="py-2.5">
                <Link to={`${base}/bookings/${d.bookingId}`} className="font-medium hover:underline">{d.title}</Link>
                <p className="text-xs text-stone-500">{d.booking} · <span className={d.overdue ? 'font-medium text-red-700' : ''}>{relative(d.dueDate)}</span></p>
              </li>
            ))}
            {o && !o.deliveries.length && <li className="py-2 text-stone-500">Nothing due in the next two weeks.</li>}
          </ul>
        </Card>
        <Card title="Tasks this week" actions={<Link to={`${base}/tasks`} className="text-sm text-stone-600 hover:underline">Board</Link>}>
          <ul className="divide-y divide-stone-100 text-sm">
            {o?.tasks.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                <span>{t.title}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-stone-500">{t.priority === 'high' && <Badge tone="red">high</Badge>}{relative(t.dueDate)}</span>
              </li>
            ))}
            {o && !o.tasks.length && <li className="py-2 text-stone-500">No tasks due this week.</li>}
          </ul>
        </Card>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Quick actions">
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            {[['quotes/new', 'New quotation'], ['bookings/new', 'New booking'], ['finance', 'Record a payment or expense'], ['tasks', 'Add a task'], ['sections', 'Change website photos'], ['posts/new', 'Write a blog post']].map(([to, l]) => (
              <Link key={to} className="rounded-md border border-stone-200 px-4 py-3 hover:bg-stone-50" to={`${base}/${to}`}>{l} →</Link>
            ))}
          </div>
        </Card>
        <Card title="Latest enquiries" actions={<Link to={`${base}/enquiries`} className="text-sm text-stone-600 hover:underline">View all</Link>}>
          {!data?.recentEnquiries?.length && <p className="text-sm text-stone-500">No enquiries yet.</p>}
          <ul className="divide-y divide-stone-100">
            {data?.recentEnquiries?.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="truncate"><strong className="font-medium">{e.name}</strong> <span className="text-stone-500">{e.location}</span></span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-stone-500">{!e.read && <Badge tone="amber">new</Badge>}{shortDate(e.createdAt.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
