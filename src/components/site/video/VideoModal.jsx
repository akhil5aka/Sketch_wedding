import { useEffect } from 'react';
import { playerSrc } from './youtube';

export default function VideoModal({ video, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  if (!video) return null;
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={video.title}>
      <button className="absolute right-5 top-3 p-2 text-4xl font-light text-white/70 hover:text-white" onClick={onClose} aria-label="Close">×</button>
      <div className="aspect-video w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
        <iframe className="h-full w-full" src={playerSrc(video.youtubeId)} title={video.title || 'Wedding film'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      </div>
      {video.title && <p className="mt-5 font-display text-xl italic text-white/80">{video.title}</p>}
    </div>
  );
}
