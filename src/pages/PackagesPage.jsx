import { Link } from 'react-router-dom';
import { useApi } from '../lib/api';
import { useSite } from '../components/site/SiteContext';
import SectionTitle from '../components/site/SectionTitle';
import Photo from '../components/site/Photo';
import { ReviewStrip } from '../components/site/Reviews';
import { Loading, ErrorState } from '../components/site/Status';

const priceOf = (p, currency = 'INR') =>
  p.priceLabel || (p.total ? `From ${new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(p.total)}` : 'Price on request');

export default function PackagesPage() {
  const { settings: s } = useSite();
  const { data, loading, error } = useApi('/packages');
  const reviews = useApi('/reviews');
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  return (
    <>
      <section className="px-6 pb-24 pt-40">
        <SectionTitle eyebrow="Packages" title="Collections">{s.packagesIntro}</SectionTitle>
        <div className={`mx-auto grid max-w-7xl gap-8 ${data.length >= 3 ? 'md:grid-cols-2 lg:grid-cols-3' : data.length === 2 ? 'md:grid-cols-2 max-w-5xl' : 'max-w-xl'}`}>
          {data.map((p) => (
            <article key={p.id} className={`flex flex-col bg-white ${p.featured ? 'ring-1 ring-gold' : 'shadow-[0_1px_0_rgba(0,0,0,0.05)]'}`}>
              {p.cover && <div className="aspect-[4/3] overflow-hidden"><Photo photo={p.cover} className="h-full w-full object-cover" sizes="(min-width:1024px) 33vw, 100vw" /></div>}
              <div className="flex flex-1 flex-col p-8 md:p-10">
                {p.featured && <p className="eyebrow mb-3">Most loved</p>}
                <h2 className="font-display text-3xl uppercase tracking-[0.1em]">{p.name}</h2>
                {p.tagline && <p className="mt-2 font-light text-ink/70">{p.tagline}</p>}
                <p className="mt-5 font-display text-2xl text-gold-dark">{priceOf(p, s.currency)}</p>
                <div className="my-6 h-px w-12 bg-gold" />
                {p.highlights.length > 0 && (
                  <ul className="flex-1 space-y-2.5 font-light">
                    {p.highlights.map((h) => <li key={h} className="flex gap-3"><span className="text-gold">✦</span>{h}</li>)}
                  </ul>
                )}
                {p.description && <p className="mt-6 whitespace-pre-line text-sm font-light leading-7 text-ink/70">{p.description}</p>}
                <Link to={`/contact?package=${p.id}`} className={`mt-8 text-center ${p.featured ? 'btn-solid' : 'btn-outline hover:bg-ink hover:text-ivory'}`}>Get a quote</Link>
              </div>
            </article>
          ))}
        </div>
        {!data.length && <p className="text-center text-ink/60">Packages are being updated. <Link to="/contact" className="text-gold underline">Ask us for a quote</Link>.</p>}
      </section>
      <ReviewStrip reviews={reviews.data} />
    </>
  );
}
