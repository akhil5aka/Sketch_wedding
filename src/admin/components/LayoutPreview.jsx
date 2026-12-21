import Gallery from '../../components/site/Gallery';
import Photo from '../../components/site/Photo';

function Frame({ label, aspect, item, width }) {
  return (
    <div style={{ width }}>
      <div className="relative overflow-hidden rounded bg-stone-800" style={{ aspectRatio: aspect }}>
        <Photo item={item} className="absolute inset-0 h-full w-full" />
        {item.caption && <p className="absolute inset-x-0 bottom-2 px-2 text-center font-display text-sm italic text-white drop-shadow">{item.caption}</p>}
      </div>
      <p className="mt-1 text-[11px] text-stone-500">{label}</p>
    </div>
  );
}

// Shows how a section will look on the live site, at desktop or phone width.
export default function LayoutPreview({ kind, items, device }) {
  if (!items.length) return <p className="py-8 text-center text-sm text-stone-500">Add photos to see a preview.</p>;
  const phone = device === 'mobile';

  if (kind === 'gallery' || kind === 'block-gallery') {
    return (
      <div className={`mx-auto rounded-md border border-stone-200 bg-[#faf7f2] p-3 ${phone ? 'w-[375px] max-w-full' : 'w-full'}`}>
        <Gallery items={items} lightbox={false} gap={phone ? 6 : 10} />
      </div>
    );
  }
  if (kind === 'slider' || kind === 'single') {
    return (
      <div className="flex flex-wrap gap-4">
        {items.map((it, i) => (
          <Frame
            key={it.id}
            item={it}
            label={`${kind === 'slider' ? `Slide ${i + 1} · ` : ''}${phone ? 'phone screen' : 'desktop screen'}`}
            aspect={phone ? (kind === 'slider' ? '9/16' : '4/5') : kind === 'slider' ? '16/9' : '21/9'}
            width={phone ? 150 : kind === 'single' ? '100%' : 320}
          />
        ))}
      </div>
    );
  }
  // grid (intro trio / about strip)
  return (
    <div className={`mx-auto grid gap-2 ${phone ? 'w-[375px] max-w-full grid-cols-2' : 'grid-cols-4'}`}>
      {items.map((it) => (
        <div key={it.id} className="aspect-[3/4] overflow-hidden rounded bg-stone-200">
          <Photo item={it} className="h-full w-full" />
        </div>
      ))}
    </div>
  );
}
