import { useState } from 'react';
import { useApi } from '../lib/api';
import SectionTitle from '../components/site/SectionTitle';
import StoryCard from '../components/site/StoryCard';
import { Loading, ErrorState } from '../components/site/Status';

export default function StoriesPage() {
  const { data, loading, error } = useApi('/stories');
  const [cat, setCat] = useState('All');
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  const cats = ['All', ...new Set(data.map((s) => s.category).filter(Boolean))];
  const list = cat === 'All' ? data : data.filter((s) => s.category === cat);

  return (
    <section className="px-6 pb-24 pt-40">
      <SectionTitle eyebrow="Wedding Stories" title="Every Photo Tells a Story">
        Real couples, real celebrations. Step into the days we had the privilege of capturing.
      </SectionTitle>
      {cats.length > 2 && (
        <div className="mb-14 flex flex-wrap justify-center gap-6 text-[11px] uppercase tracking-[0.25em]">
          {cats.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`pb-1 ${cat === c ? 'border-b border-gold text-ink' : 'text-ink/50 hover:text-ink'}`}>{c}</button>
          ))}
        </div>
      )}
      <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((s) => <StoryCard key={s.id} story={s} />)}
      </div>
      {!list.length && <p className="text-center text-ink/60">New stories are coming soon.</p>}
    </section>
  );
}
