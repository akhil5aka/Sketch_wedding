import Gallery from './Gallery';
import { SIZE_WIDTH } from '../../shared/sections';
import Photo from './Photo';
import { useState } from 'react';
import Lightbox from './Lightbox';

const justify = { left: 'mr-auto', center: 'mx-auto', right: 'ml-auto' };
const textAlign = { left: 'text-left', center: 'text-center', right: 'text-right' };

function ImageBlock({ item }) {
  const [open, setOpen] = useState(false);
  const full = item.size === 'full' || item.size === 'auto';
  const pct = full ? 100 : SIZE_WIDTH[item.size];
  // Small/medium images aligned left/right let the text flow beside them on wide screens.
  const floated = !full && item.align !== 'center';
  return (
    <figure
      className={`my-10 ${full ? 'md:-mx-24' : ''} ${floated ? (item.align === 'left' ? 'md:float-left md:mr-8' : 'md:float-right md:ml-8') : justify[item.align]} max-md:!w-full`}
      style={{ width: floated ? `${Math.min(pct, 50)}%` : `${full ? 'auto' : pct + '%'}` }}
    >
      <Photo item={item} className="w-full cursor-zoom-in" style={{ aspectRatio: item.photo.ratio, maxHeight: '85vh' }} onClick={() => setOpen(true)} />
      {item.caption && <figcaption className={`mt-3 font-display italic text-ink/60 ${textAlign[item.align]}`}>{item.caption}</figcaption>}
      {open && <Lightbox items={[item]} index={0} onIndex={() => {}} onClose={() => setOpen(false)} />}
    </figure>
  );
}

export default function Blocks({ blocks = [] }) {
  return (
    <div className="flow-root">
      {blocks.map((b) => {
        switch (b.type) {
          case 'heading':
            return <h2 key={b.id} className="mb-5 mt-12 font-display text-3xl md:text-4xl">{b.text}</h2>;
          case 'paragraph':
            return <p key={b.id} className="mb-6 whitespace-pre-line text-[17px] font-light leading-8 text-ink/80">{b.text}</p>;
          case 'quote':
            return (
              <blockquote key={b.id} className="clear-both my-12 border-y border-gold/40 py-8 text-center">
                <p className="font-display text-2xl italic leading-relaxed md:text-3xl">“{b.text}”</p>
                {b.cite && <cite className="mt-4 block text-xs not-italic uppercase tracking-[0.25em] text-gold">{b.cite}</cite>}
              </blockquote>
            );
          case 'image':
            return <ImageBlock key={b.id} item={b.item} />;
          case 'gallery':
            return <div key={b.id} className="clear-both my-12 md:-mx-24"><Gallery items={b.items} gap={8} /></div>;
          default:
            return null;
        }
      })}
    </div>
  );
}
