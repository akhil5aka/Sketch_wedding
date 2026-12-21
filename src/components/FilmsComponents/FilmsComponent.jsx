import { useState } from 'react';
import { useApi } from '../../lib/api';
import SectionTitle from '../site/SectionTitle';
import VideoCard from '../site/video/VideoCard';

const PAGE = 9;

// Newest uploads from the studio's YouTube channel (served by /api/channel,
// which reads YouTube's public feed). Thumbnails only: a film loads when
// clicked, so the page stays light.
export default function FilmsComponent({ onPlay, exclude = [] }) {
  const { data } = useApi('/channel');
  const [shown, setShown] = useState(PAGE);
  const skip = new Set((exclude || []).map((v) => v.youtubeId));
  const films = (data || []).filter((v) => !skip.has(v.youtubeId));
  if (!films.length) return null;

  return (
    <section className="bg-ivory px-6 py-20">
      <SectionTitle title="Latest From Our Channel">
        Every wedding is a cinematic journey. Explore our newest films, straight from our YouTube channel.
      </SectionTitle>
      <div className="mx-auto grid max-w-7xl gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {films.slice(0, shown).map((v) => <VideoCard key={v.id} video={v} onPlay={onPlay} />)}
      </div>
      {shown < films.length && (
        <div className="mt-12 text-center">
          <button type="button" className="border border-ink px-8 py-3 text-xs uppercase tracking-[0.25em] transition hover:bg-ink hover:text-ivory" onClick={() => setShown((n) => n + PAGE)}>
            Show more films
          </button>
        </div>
      )}
    </section>
  );
}
