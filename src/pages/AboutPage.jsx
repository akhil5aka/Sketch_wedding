import { Link } from 'react-router-dom';
import { useSite } from '../components/site/SiteContext';
import Photo from '../components/site/Photo';
import Prose from '../components/site/Prose';
import SectionTitle from '../components/site/SectionTitle';
import { Loading } from '../components/site/Status';

export default function AboutPage() {
  const { settings: s, sections, loading } = useSite();
  if (loading) return <Loading />;
  const photos = sections.about || [];
  return (
    <>
      <section className="px-6 pb-16 pt-40">
        <SectionTitle eyebrow="About us" title={s.aboutHeading || 'Our Story'} />
        {photos.length > 0 && (
          <div className={`mx-auto mb-20 grid max-w-6xl grid-cols-2 gap-4 ${photos.length >= 4 ? 'md:grid-cols-4' : photos.length === 3 ? 'md:grid-cols-3' : ''}`}>
            {photos.map((it, i) => (
              <div key={it.id} className={`overflow-hidden ${i % 2 ? 'aspect-[3/4] md:mt-12' : 'aspect-[3/4]'}`}>
                <Photo item={it} className="h-full w-full" />
              </div>
            ))}
          </div>
        )}
        <div className="mx-auto max-w-3xl"><Prose text={s.aboutText} /></div>
      </section>
      {s.quote && <p className="mx-auto max-w-3xl px-6 py-16 text-center font-display text-3xl italic">“{s.quote}”</p>}
      <div className="pb-24 text-center"><Link to="/contact" className="btn-solid">Let's create magic together</Link></div>
    </>
  );
}
