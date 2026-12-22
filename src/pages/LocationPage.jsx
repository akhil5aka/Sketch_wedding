import { Link, useParams } from 'react-router-dom';
import { useApi } from '../lib/api';
import { textBlocks } from '../lib/format';
import SectionTitle from '../components/site/SectionTitle';
import StoryCard from '../components/site/StoryCard';
import EnquiryForm from '../components/site/EnquiryForm';
import { ReviewCard } from '../components/site/Reviews';
import { useSite } from '../components/site/SiteContext';
import { Loading, ErrorState } from '../components/site/Status';

export default function LocationPage() {
  const { slug } = useParams();
  const { settings: s } = useSite();
  const { data, loading, error } = useApi(`/locations/${encodeURIComponent(slug)}`);
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  const intro = data.intro ||
    `Looking for a wedding photographer in ${data.name}? ${s.siteName || 'We'} photograph${s.siteName ? 's' : ''} candid, emotional weddings and make cinematic films in ${data.name} and beyond. ${data.stories.length ? `Here are some of the weddings we've told the story of in ${data.name}.` : ''}`;
  return (
    <>
      <section className="px-6 pb-20 pt-40">
        <div className="mx-auto max-w-3xl text-center">
          <p className="eyebrow mb-4">{data.name}</p>
          <h1 className="font-display text-[1.7rem] uppercase leading-tight tracking-[0.08em] sm:text-4xl sm:tracking-[0.12em] md:text-5xl">Wedding Photographer in {data.name}</h1>
          <div className="mx-auto mt-6 h-px w-16 bg-gold" />
          <div className="mt-8 space-y-4 text-lg font-light leading-relaxed text-ink/75">
            {textBlocks(intro).map((b, i) => (b.type === 'h' ? <h2 key={i} className="pt-4 font-display text-2xl text-ink">{b.text}</h2> : <p key={i}>{b.text}</p>))}
          </div>
        </div>
      </section>
      {data.stories.length > 0 && (
        <section className="bg-white px-6 py-20">
          <SectionTitle eyebrow="Real weddings" title={`Weddings in ${data.name}`} />
          <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
            {data.stories.map((st) => <StoryCard key={st.id} story={st} />)}
          </div>
        </section>
      )}
      {data.reviews.length > 0 && (
        <section className="bg-sand/60 px-6 py-20">
          <SectionTitle eyebrow="Kind words" title={`Couples in ${data.name}`} />
          <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-2">{data.reviews.slice(0, 4).map((r) => <ReviewCard key={r.id} review={r} />)}</div>
        </section>
      )}
      <section className="px-6 py-24">
        <SectionTitle eyebrow="Let's talk" title={`Getting married in ${data.name}?`}>Check your date and tell us about your plans.</SectionTitle>
        <div className="mx-auto max-w-3xl"><EnquiryForm /></div>
      </section>
      {data.others.length > 0 && (
        <nav className="border-t border-ink/10 px-6 py-12 text-center">
          <p className="eyebrow mb-5">We also photograph weddings in</p>
          <p className="mx-auto flex max-w-4xl flex-wrap justify-center gap-x-6 gap-y-2 text-sm uppercase tracking-[0.2em]">
            {data.others.map((o) => <Link key={o.slug} to={`/wedding-photographer/${o.slug}`} className="hover:text-gold">{o.name}</Link>)}
          </p>
        </nav>
      )}
    </>
  );
}
