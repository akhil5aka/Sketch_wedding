import { useEffect, useState } from 'react';
import Photo from './Photo';
import YouTubeBackground from './video/YouTubeBackground';

export default function HeroSlider({ items = [], title, subtitle, height = 'h-screen', interval = 6000, video }) {
  const [i, setI] = useState(0);
  const n = items.length;

  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), interval);
    return () => clearInterval(t);
  }, [n, interval]);

  const current = items[i % Math.max(n, 1)];
  return (
    <section className={`relative ${height} min-h-[520px] w-full overflow-hidden bg-ink`}>
      {items.map((it, idx) => (
        <Photo
          key={it.id}
          item={it}
          eager={idx === 0}
          className={`absolute inset-0 h-full w-full transition-[opacity,transform] duration-[1600ms] ease-out ${
            idx === i ? 'scale-100 opacity-100' : 'scale-105 opacity-0'
          }`}
        />
      ))}
      {/* An autoplaying film replaces the slideshow; the photos stay underneath as the poster. */}
      {video && <YouTubeBackground videoId={video.youtubeId} className="!bg-transparent" />}
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/10 to-black/50" />
      <div className="relative flex h-full flex-col items-center justify-center px-6 text-center text-white">
        <h1 className="font-display text-4xl uppercase tracking-[0.14em] sm:text-5xl sm:tracking-[0.18em] md:text-7xl lg:text-8xl fade-in">{title}</h1>
        <p key={i} className="mt-6 font-display text-xl italic md:text-2xl fade-in">{current?.caption || subtitle}</p>
      </div>
      {n > 1 && !video && (
        <div className="absolute bottom-10 left-0 right-0 flex justify-center gap-3">
          {items.map((it, idx) => (
            <button
              key={it.id}
              onClick={() => setI(idx)}
              aria-label={`Slide ${idx + 1}`}
              className={`h-px transition-all duration-500 ${idx === i ? 'w-12 bg-white' : 'w-6 bg-white/50'}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
