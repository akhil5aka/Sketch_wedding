import { useSite } from '../components/site/SiteContext';
import Gallery from '../components/site/Gallery';
import SectionTitle from '../components/site/SectionTitle';
import { Loading } from '../components/site/Status';

export default function PortfolioPage() {
  const { sections, loading } = useSite();
  if (loading) return <Loading />;
  return (
    <section className="px-3 pb-24 pt-40 md:px-8">
      <SectionTitle eyebrow="Portfolio" title="Our Favourite Frames">
        A collection of portraits, rituals, laughter and quiet moments from weddings across India and beyond.
      </SectionTitle>
      <div className="mx-auto max-w-[1600px]"><Gallery items={sections.portfolio || []} /></div>
    </section>
  );
}
