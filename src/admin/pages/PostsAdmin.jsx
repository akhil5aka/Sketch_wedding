import { Link } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Badge, Button, PageHeader } from '../ui';

export default function PostsAdmin({ base }) {
  const { data, loading } = useApi('/admin/posts');
  return (
    <>
      <PageHeader title="Blog" subtitle="Write posts with text, quotes, images and galleries, and place each image exactly where you want it." actions={<Link to={`${base}/posts/new`}><Button>+ New post</Button></Link>} />
      {loading && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
        {data?.map((p) => (
          <Link key={p.id} to={`${base}/posts/${p.id}`} className="flex items-center gap-4 p-3 hover:bg-stone-50">
            <div className="h-14 w-20 shrink-0 overflow-hidden rounded bg-stone-100">{p.cover && <img src={p.cover.url} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{p.title}</p>
              <p className="truncate text-sm text-stone-500">{p.published ? `Published ${formatDate(p.publishedAt)}` : `Draft · edited ${formatDate(p.updatedAt)}`}{p.tags?.length ? ` · ${p.tags.join(', ')}` : ''}</p>
            </div>
            {p.published ? <Badge tone="green">Live</Badge> : <Badge>Draft</Badge>}
          </Link>
        ))}
        {data && !data.length && <p className="p-10 text-center text-sm text-stone-500">No posts yet. Write your first one.</p>}
      </div>
    </>
  );
}
