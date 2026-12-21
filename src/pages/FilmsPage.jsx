import { useState } from 'react';
import { useApi } from '../lib/api';
import SectionTitle from '../components/site/SectionTitle';
import VideoCard from '../components/site/video/VideoCard';
import VideoModal from '../components/site/video/VideoModal';
import YouTubeBackground from '../components/site/video/YouTubeBackground';
import FilmsComponent from '../components/FilmsComponents/FilmsComponent';
import { Loading } from '../components/site/Status';

const HAS_CHANNEL = Boolean(import.meta.env.VITE_YOUTUBE_API_KEY && import.meta.env.VITE_YOUTUBE_CHANNEL_ID);

export default function FilmsPage() {
  const { data: videos, loading } = useApi('/videos');
  const [playing, setPlaying] = useState(null);
  if (loading) return <Loading className="h-screen" />;

  const featured = videos?.find((v) => v.featured) || videos?.[0];
  const groups = new Map();
  for (const v of videos || []) {
    const g = v.group || 'Wedding Films';
    groups.set(g, [...(groups.get(g) || []), v]);
  }

  return (
    <>
      <section className="relative flex h-[75vh] min-h-[480px] items-center justify-center overflow-hidden bg-ink text-center text-white">
        {featured && <YouTubeBackground videoId={featured.youtubeId} />}
        <div className="absolute inset-0 bg-black/45" />
        <div className="relative px-6">
          <p className="eyebrow mb-5 !text-gold-light">True to life films</p>
          <h1 className="font-display text-5xl uppercase tracking-[0.15em] md:text-7xl">Wedding Films</h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg font-light text-white/85">Every wedding is a cinematic journey. Hover to preview, click to watch with sound.</p>
        </div>
      </section>

      {[...groups].map(([name, list]) => (
        <section key={name} className="px-6 py-20">
          <SectionTitle title={name} />
          <div className="mx-auto grid max-w-7xl gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((v) => <VideoCard key={v.id} video={v} onPlay={setPlaying} />)}
          </div>
        </section>
      ))}

      {HAS_CHANNEL && <FilmsComponent />}
      {playing && <VideoModal video={playing} onClose={() => setPlaying(null)} />}
    </>
  );
}
