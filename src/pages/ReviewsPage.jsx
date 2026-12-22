import { Link } from 'react-router-dom';
import { useApi } from '../lib/api';
import SectionTitle from '../components/site/SectionTitle';
import { ReviewCard, Stars } from '../components/site/Reviews';
import { Loading, ErrorState } from '../components/site/Status';

export default function ReviewsPage() {
  const { data, loading, error } = useApi('/reviews');
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  const avg = data.length ? data.reduce((s, r) => s + r.rating, 0) / data.length : 0;
  return (
    <section className="bg-sand/40 px-6 pb-24 pt-40">
      <SectionTitle eyebrow="Reviews" title="Kind Words">
        {data.length ? (
          <span className="flex flex-col items-center gap-2">
            <Stars value={Math.round(avg)} className="text-2xl" />
            <span>{avg.toFixed(1)} from {data.length} couple{data.length > 1 ? 's' : ''}</span>
          </span>
        ) : 'Reviews from our couples will appear here.'}
      </SectionTitle>
      <div className="mx-auto max-w-6xl columns-1 gap-8 md:columns-2 [&>*]:mb-8 [&>*]:break-inside-avoid">
        {data.map((r) => <ReviewCard key={r.id} review={r} large={r.featured} />)}
      </div>
      <div className="mt-10 text-center"><Link to="/contact" className="btn-solid">Check your date</Link></div>
    </section>
  );
}
