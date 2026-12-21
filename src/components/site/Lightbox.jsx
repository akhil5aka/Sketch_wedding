import { useEffect } from 'react';

export default function Lightbox({ items, index, onClose, onIndex }) {
  const item = items[index];
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % items.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [index, items.length, onClose, onIndex]);

  if (!item) return null;
  const btn = 'absolute top-1/2 -translate-y-1/2 p-4 text-3xl text-white/70 hover:text-white';
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95" onClick={onClose} role="dialog" aria-modal="true">
      <img
        src={item.photo.url}
        alt={item.photo.alt || ''}
        className="max-h-[88vh] max-w-[92vw] object-contain fade-in"
        key={item.id}
        onClick={(e) => e.stopPropagation()}
      />
      {item.caption && <p className="absolute bottom-6 left-0 right-0 text-center font-display text-lg italic text-white/80">{item.caption}</p>}
      <span className="absolute left-6 top-5 text-xs tracking-widest text-white/60">{index + 1} / {items.length}</span>
      <button className="absolute right-5 top-3 p-2 text-4xl font-light text-white/70 hover:text-white" onClick={onClose} aria-label="Close">×</button>
      {items.length > 1 && (
        <>
          <button className={`${btn} left-1`} onClick={(e) => { e.stopPropagation(); onIndex((index - 1 + items.length) % items.length); }} aria-label="Previous">‹</button>
          <button className={`${btn} right-1`} onClick={(e) => { e.stopPropagation(); onIndex((index + 1) % items.length); }} aria-label="Next">›</button>
        </>
      )}
    </div>
  );
}
