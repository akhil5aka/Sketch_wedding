import { Link } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge, Button, PageHeader } from '../ui';
import InstagramPanel from '../components/InstagramPanel';

export default function StoriesAdmin({ base }) {
  const { data, loading, reload } = useApi('/admin/stories');
  return (
    <>
      <PageHeader
        title="Wedding stories"
        subtitle="Each story gets its own page with a banner, text and a ratio-aware gallery."
        actions={<Link to={`${base}/stories/new`}><Button>+ New story</Button></Link>}
      />
      <InstagramPanel onImported={reload} />
      {loading && !data && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.map((s) => (
          <Link key={s.id} to={`${base}/stories/${s.id}`} className="overflow-hidden rounded-lg border border-stone-200 bg-white hover:border-stone-400">
            <div className="aspect-[3/2] bg-stone-100">{s.cover && <img src={s.cover.url} alt="" className="h-full w-full object-cover" />}</div>
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-sans font-semibold">{s.couple}</h3>
                <span className="flex shrink-0 gap-1">
                  {s.fromInstagram && <Badge tone="blue">Instagram</Badge>}
                  {s.published ? <Badge tone="green">Live</Badge> : <Badge tone={s.fromInstagram ? 'amber' : 'stone'}>{s.fromInstagram ? 'To review' : 'Draft'}</Badge>}
                </span>
              </div>
              <p className="mt-1 text-sm text-stone-500">{[formatDate(s.date), s.location, `${s.photoCount} photo${s.photoCount === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</p>
            </div>
          </Link>
        ))}
      </div>
      {data && !data.length && <p className="py-10 text-center text-sm text-stone-500">No stories yet.</p>}
    </>
  );
}
