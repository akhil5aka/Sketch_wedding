import { Link } from 'react-router-dom';
import { formatDate } from '../../lib/format';
import Photo from './Photo';

export function Stars({ value, className = '' }) {
  return (
    <span className={`tracking-[0.15em] text-gold ${className}`} aria-label={`${value} out of 5 stars`}>
      {'★★★★★'.slice(0, value)}<span className="text-ink/15">{'★★★★★'.slice(value)}</span>
    </span>
  );
}

export function ReviewCard({ review: r, large = false }) {
  return (
    <figure className="flex h-full flex-col bg-white p-8 shadow-[0_1px_0_rgba(0,0,0,0.04)] md:p-10">
      <Stars value={r.rating} />
      <blockquote className={`mt-5 flex-1 font-display italic leading-snug text-ink/85 ${large ? 'text-2xl' : 'text-xl'}`}>“{r.text}”</blockquote>
      <figcaption className="mt-6 flex items-center gap-4">
        {r.photo && <Photo photo={r.photo} className="h-12 w-12 shrink-0 rounded-full object-cover" sizes="48px" />}
        <span>
          <span className="block text-sm uppercase tracking-[0.2em]">{r.name}</span>
          <span className="block text-xs text-ink/50">{[r.location, r.date && formatDate(r.date, { month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}</span>
        </span>
      </figcaption>
    </figure>
  );
}

// Home-page strip: up to three reviews, featured first.
export function ReviewStrip({ reviews }) {
  if (!reviews?.length) return null;
  return (
    <section className="bg-sand/60 px-6 py-24">
      <div className="mx-auto mb-12 max-w-3xl text-center">
        <p className="eyebrow mb-4">Kind words</p>
        <h2 className="font-display text-4xl uppercase tracking-[0.12em] md:text-5xl">From Our Couples</h2>
        <div className="mx-auto mt-6 h-px w-16 bg-gold" />
      </div>
      <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-2 lg:grid-cols-3">
        {reviews.slice(0, 3).map((r) => <ReviewCard key={r.id} review={r} />)}
      </div>
      {reviews.length > 3 && (
        <div className="mt-14 text-center"><Link to="/reviews" className="btn-outline hover:bg-ink hover:text-ivory">Read all reviews</Link></div>
      )}
    </section>
  );
}
