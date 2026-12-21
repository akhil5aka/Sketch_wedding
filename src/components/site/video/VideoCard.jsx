import { useState } from 'react';
import YouTubeBackground from './YouTubeBackground';
import { thumb } from './youtube';

// Thumbnail that plays a muted preview on hover (desktop) and opens the full
// film on click.
export default function VideoCard({ video, onPlay, aspect = 'aspect-video' }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={() => onPlay(video)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="group block w-full text-left"
      aria-label={`Play ${video.title || 'wedding film'}`}
    >
      <div className={`relative ${aspect} overflow-hidden bg-ink`}>
        <img src={thumb(video.youtubeId)} alt={video.title || 'Wedding film'} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
        {hover && <YouTubeBackground videoId={video.youtubeId} className="!bg-transparent" />}
        <div className="absolute inset-0 bg-black/20 transition group-hover:bg-black/0" />
        <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 text-white backdrop-blur-sm transition group-hover:scale-110 group-hover:opacity-0">
          <svg viewBox="0 0 24 24" className="ml-1 h-6 w-6 fill-current"><path d="M8 5v14l11-7z" /></svg>
        </span>
      </div>
      {video.title && <h3 className="mt-4 font-display text-xl leading-snug transition-colors group-hover:text-gold">{video.title}</h3>}
    </button>
  );
}
