import { Link } from 'react-router-dom';
import { useSite } from '../components/site/SiteContext';
import { useApi } from '../lib/api';
import HeroSlider from '../components/site/HeroSlider';
import Photo from '../components/site/Photo';
import Gallery from '../components/site/Gallery';
import SectionTitle from '../components/site/SectionTitle';
import StoryCard from '../components/site/StoryCard';
import PostCard from '../components/site/PostCard';
import EnquiryForm from '../components/site/EnquiryForm';
import Prose from '../components/site/Prose';
import { Loading } from '../components/site/Status';
import FilmReel from '../components/site/video/FilmReel';
import { ReviewStrip } from '../components/site/Reviews';

export default function HomePage() {
  const { settings: s, sections, loading } = useSite();
  const stories = useApi('/stories');
  const posts = useApi('/posts');
  const videos = useApi('/videos');
  const reviews = useApi('/reviews');
  if (loading) return <Loading className="h-screen" />;

  const intro = sections['home-intro'] || [];
  const banner = sections['home-banner']?.[0];
  const heroVideo = videos.data?.find((v) => v.hero);
  const showcase = sections['home-showcase'] || [];

  return (
    <>
      <HeroSlider items={sections['home-hero']} title={s.heroTitle} subtitle={s.heroSubtitle} video={heroVideo} />

      {/* Intro */}
      <section className="px-6 py-24 md:py-32">
        <div className="mx-auto grid max-w-7xl items-center gap-16 lg:grid-cols-2">
          <div>
            <p className="eyebrow mb-5">{s.tagline}</p>
            <h2 className="font-display text-4xl leading-tight md:text-6xl">{s.introHeading}</h2>
            <div className="my-8 h-px w-16 bg-gold" />
            <Prose text={s.introText} />
            {s.servingLine && <p className="mt-6 text-xs uppercase leading-6 tracking-[0.2em] text-ink/50">{s.servingLine}</p>}
            <Link to="/about" className="btn-outline mt-10 hover:bg-ink hover:text-ivory">Discover more</Link>
          </div>
          {intro.length > 0 && (
            <div className="grid grid-cols-3 items-center gap-3 md:gap-5">
              {intro.map((it, i) => (
                <div key={it.id} className={`overflow-hidden ${i === 1 ? 'aspect-[3/5]' : 'aspect-[3/4]'}`}>
                  <Photo item={it} className="h-full w-full" />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Stories */}
      {stories.data?.length > 0 && (
        <section className="bg-white px-6 py-24">
          <SectionTitle eyebrow="Showcase" title="Love Stories">
            Every couple writes their own story. These are a few we were lucky enough to tell.
          </SectionTitle>
          <div className="mx-auto grid max-w-7xl gap-x-10 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
            {stories.data.slice(0, 6).map((st) => <StoryCard key={st.id} story={st} />)}
          </div>
          <div className="mt-16 text-center">
            <Link to="/stories" className="btn-outline hover:bg-ink hover:text-ivory">View all stories</Link>
          </div>
        </section>
      )}

      {/* Films: autoplaying reel + hover-preview grid (falls back to the photo banner when there are no videos) */}
      {videos.data?.length ? (
        <FilmReel videos={videos.data} title={s.filmsTitle} text={s.filmsText} />
      ) : (
        <section className="relative flex min-h-[560px] items-center justify-center overflow-hidden bg-ink px-6 py-24 text-center text-white">
          {banner && <Photo item={banner} className="absolute inset-0 h-full w-full opacity-50" />}
          <div className="relative max-w-3xl">
            <p className="eyebrow mb-5 !text-gold-light">Cinematic storytelling</p>
            <h2 className="font-display text-5xl uppercase tracking-[0.15em] md:text-6xl">{s.filmsTitle}</h2>
            <p className="mx-auto mt-6 max-w-2xl text-lg font-light leading-8 text-white/85">{s.filmsText}</p>
            <Link to="/films" className="btn-outline mt-10 hover:bg-white hover:text-ink">Watch our films</Link>
          </div>
        </section>
      )}

      {/* Featured gallery */}
      {showcase.length > 0 && (
        <section className="bg-white px-4 py-24 md:px-8">
          <SectionTitle eyebrow="Portfolio" title="Moments We Love" />
          <div className="mx-auto max-w-7xl">
            <Gallery items={showcase} />
          </div>
          <div className="mt-16 text-center">
            <Link to="/portfolio" className="btn-outline hover:bg-ink hover:text-ivory">See the full portfolio</Link>
          </div>
        </section>
      )}

      <ReviewStrip reviews={reviews.data} />

      {/* Quote */}
      {s.quote && (
        <section className="px-6 py-24 text-center">
          <p className="mx-auto max-w-3xl font-display text-3xl italic leading-snug md:text-4xl">“{s.quote}”</p>
        </section>
      )}

      {/* Blog */}
      {posts.data?.length > 0 && (
        <section className="bg-sand/60 px-6 py-24">
          <SectionTitle eyebrow="Journal" title="Read Our Blog" />
          <div className="mx-auto grid max-w-7xl gap-12 md:grid-cols-3">
            {posts.data.slice(0, 3).map((p) => <PostCard key={p.id} post={p} />)}
          </div>
        </section>
      )}

      {/* Enquiry */}
      <section className="px-6 py-24">
        <SectionTitle eyebrow="Let's talk" title="Tell Us Your Dream">
          Share a few details about your celebration and we'll get back to you with availability and packages.
        </SectionTitle>
        <div className="mx-auto max-w-3xl"><EnquiryForm /></div>
      </section>
    </>
  );
}
