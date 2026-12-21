import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import YouTubeBackground from './YouTubeBackground';
import VideoModal from './VideoModal';
import VideoCard from './VideoCard';
import { command } from './youtube';

// Home page films section: a full-bleed autoplaying film with sound toggle,
// followed by a grid of more films that preview on hover.
export default function FilmReel({ videos = [], title, text }) {
  const featured = videos.find((v) => v.featured) || videos[0];
  const rest = videos.filter((v) => v !== featured && !v.hero).slice(0, 6);
  const frame = useRef(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(null);
  if (!featured) return null;

  const toggleSound = () => {
    command(frame.current, muted ? 'unMute' : 'mute');
    if (muted) command(frame.current, 'setVolume', [80]);
    setMuted(!muted);
  };

  return (
    <>
      <section className="relative flex h-[85vh] min-h-[520px] items-end overflow-hidden bg-ink text-white">
        <YouTubeBackground ref={frame} videoId={featured.youtubeId} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/30" />
        <div className="relative mx-auto flex w-full max-w-7xl flex-wrap items-end justify-between gap-8 px-6 pb-14">
          <div className="max-w-2xl">
            <p className="eyebrow mb-4 !text-gold-light">Cinematic storytelling</p>
            <h2 className="font-display text-5xl uppercase tracking-[0.12em] md:text-7xl">{title}</h2>
            {featured.title && <p className="mt-4 font-display text-2xl italic text-white/90">{featured.title}</p>}
            {text && <p className="mt-4 max-w-xl font-light leading-7 text-white/80">{text}</p>}
          </div>
          <div className="flex flex-wrap gap-3">
            <button onClick={toggleSound} className="btn-outline hover:bg-white hover:text-ink" aria-pressed={!muted}>
              {muted ? '🔇 Sound on' : '🔊 Sound off'}
            </button>
            <button onClick={() => setPlaying(featured)} className="btn-outline border-white bg-white text-ink hover:bg-transparent hover:text-white">▶ Watch full film</button>
          </div>
        </div>
      </section>

      {rest.length > 0 && (
        <section className="bg-ink px-6 pb-24 pt-20 text-ivory">
          <div className="mx-auto max-w-7xl">
            <div className="mb-12 flex flex-wrap items-end justify-between gap-4">
              <h2 className="font-display text-4xl uppercase tracking-[0.12em]">Cinematic Moments</h2>
              <Link to="/films" className="text-xs uppercase tracking-[0.25em] text-gold-light hover:text-white">All films →</Link>
            </div>
            <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((v) => <VideoCard key={v.id} video={v} onPlay={setPlaying} />)}
            </div>
          </div>
        </section>
      )}
      {playing && <VideoModal video={playing} onClose={() => setPlaying(null)} />}
    </>
  );
}
