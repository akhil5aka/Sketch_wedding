import { Link, useParams } from 'react-router-dom';
import { useApi } from '../lib/api';
import { formatDate } from '../lib/format';
import Photo from '../components/site/Photo';
import Blocks from '../components/site/Blocks';
import { Loading, ErrorState } from '../components/site/Status';

export default function BlogPostPage() {
  const { slug } = useParams();
  const { data: p, loading, error } = useApi(`/posts/${encodeURIComponent(slug)}`);
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  return (
    <article className="pb-24 pt-36">
      <header className="mx-auto max-w-3xl px-6 text-center">
        <p className="eyebrow">{[formatDate(p.publishedAt), ...(p.tags || [])].filter(Boolean).join(' · ')}</p>
        <h1 className="mt-5 font-display text-3xl leading-tight sm:text-4xl md:text-6xl">{p.title}</h1>
        {p.excerpt && <p className="mt-6 font-display text-xl italic text-ink/70">{p.excerpt}</p>}
      </header>
      {p.cover && (
        <div className="mx-auto mt-14 max-w-6xl px-4">
          <Photo photo={p.cover} eager className="max-h-[80vh] w-full object-cover" />
        </div>
      )}
      <div className="mx-auto mt-16 max-w-3xl px-6"><Blocks blocks={p.blocks} /></div>
      <nav className="mx-auto mt-20 flex max-w-3xl justify-between gap-6 border-t border-ink/10 px-6 pt-10 text-xs uppercase tracking-[0.2em]">
        {p.prev ? <Link to={`/blog/${p.prev.slug}`} className="hover:text-gold">← {p.prev.title}</Link> : <span />}
        {p.next ? <Link to={`/blog/${p.next.slug}`} className="text-right hover:text-gold">{p.next.title} →</Link> : <span />}
      </nav>
    </article>
  );
}
