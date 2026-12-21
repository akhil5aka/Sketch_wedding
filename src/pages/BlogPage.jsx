import { useState } from 'react';
import { useApi } from '../lib/api';
import SectionTitle from '../components/site/SectionTitle';
import PostCard from '../components/site/PostCard';
import { Loading, ErrorState } from '../components/site/Status';

export default function BlogPage() {
  const { data, loading, error } = useApi('/posts');
  const [tag, setTag] = useState('All');
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  const tags = ['All', ...new Set(data.flatMap((p) => p.tags || []))];
  const list = tag === 'All' ? data : data.filter((p) => p.tags?.includes(tag));
  return (
    <section className="px-6 pb-24 pt-40">
      <SectionTitle eyebrow="Journal" title="The Blog">
        Wedding trends, planning tips and behind-the-scenes stories from our team.
      </SectionTitle>
      {tags.length > 2 && (
        <div className="mb-14 flex flex-wrap justify-center gap-6 text-[11px] uppercase tracking-[0.25em]">
          {tags.map((t) => (
            <button key={t} onClick={() => setTag(t)} className={`pb-1 ${tag === t ? 'border-b border-gold' : 'text-ink/50 hover:text-ink'}`}>{t}</button>
          ))}
        </div>
      )}
      <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-16 md:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => <PostCard key={p.id} post={p} />)}
      </div>
      {!list.length && <p className="text-center text-ink/60">No posts yet. Check back soon.</p>}
    </section>
  );
}
