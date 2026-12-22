import { Link, useParams } from 'react-router-dom';
import { useApi } from '../lib/api';
import { formatDate } from '../lib/format';
import Photo from '../components/site/Photo';
import Gallery from '../components/site/Gallery';
import Prose from '../components/site/Prose';
import { Loading, ErrorState } from '../components/site/Status';

export default function StoryPage() {
  const { slug } = useParams();
  const { data: s, loading, error } = useApi(`/stories/${encodeURIComponent(slug)}`);
  if (loading) return <Loading className="h-screen" />;
  if (error) return <ErrorState error={error} />;

  return (
    <article>
      <header className="relative flex h-screen min-h-[520px] items-center justify-center overflow-hidden bg-ink text-center text-white">
        {s.banner && <Photo photo={s.banner} eager className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-black/40" />
        <div className="relative px-6 fade-in">
          <p className="eyebrow mb-6 !text-white/80">{[s.category, s.location].filter(Boolean).join(' · ')}</p>
          <h1 className="font-display text-4xl uppercase tracking-[0.12em] sm:text-5xl sm:tracking-[0.15em] md:text-7xl">{s.couple}</h1>
          {s.date && <p className="mt-6 font-display text-xl italic">{formatDate(s.date)}</p>}
          <a href="#gallery" className="btn-outline mt-12 hover:bg-white hover:text-ink">View the story</a>
        </div>
      </header>

      {(s.title || s.body || s.excerpt) && (
        <section className="mx-auto max-w-3xl px-6 pb-8 pt-24 text-center">
          {s.title && <h2 className="font-display text-3xl leading-snug md:text-5xl">{s.title}</h2>}
          <div className="mx-auto my-8 h-px w-16 bg-gold" />
          <div className="text-left">{s.body ? <Prose text={s.body} /> : <p className="text-center text-lg font-light text-ink/70">{s.excerpt}</p>}</div>
        </section>
      )}

      <section id="gallery" className="scroll-mt-20 px-3 py-16 md:px-8">
        <div className="mx-auto max-w-[1600px]"><Gallery items={s.gallery} /></div>
      </section>

      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-6 border-t border-ink/10 px-6 py-12 text-xs uppercase tracking-[0.25em]">
        {s.prev ? <Link to={`/story/${s.prev.slug}`} className="hover:text-gold">← {s.prev.couple}</Link> : <span />}
        <Link to="/stories" className="text-ink/50 hover:text-gold">All stories</Link>
        {s.next ? <Link to={`/story/${s.next.slug}`} className="hover:text-gold">{s.next.couple} →</Link> : <span />}
      </nav>
    </article>
  );
}
