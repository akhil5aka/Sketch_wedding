import { useState } from 'react';
import Photo from './Photo';
import Lightbox from './Lightbox';
import useElementWidth from './useElementWidth';
import { buildRows, targetHeightFor } from '../../lib/justify';
import { SIZE_WIDTH } from '../../shared/sections';

const justify = { left: 'mr-auto', center: 'mx-auto', right: 'ml-auto' };
const textAlign = { left: 'text-left', center: 'text-center', right: 'text-right' };

// Ratio-aware gallery. `items` are placements with a resolved `photo`.
export default function Gallery({ items = [], gap = 12, lightbox = true, targetHeight, className = '' }) {
  const [ref, width] = useElementWidth();
  const [open, setOpen] = useState(-1);
  const h = targetHeight || targetHeightFor(width);
  const narrow = width < 640;
  const rows = width ? buildRows(items, width, { targetHeight: h, gap }) : [];
  const indexOf = (it) => items.indexOf(it);

  const tile = (it, style) => (
    <figure key={it.id} className="group relative m-0 overflow-hidden" style={style}>
      <Photo
        item={it}
        sizes={style?.width ? `${Math.ceil(style.width)}px` : '100vw'}
        className={`block h-full w-full transition duration-700 group-hover:scale-[1.02] ${lightbox ? 'cursor-zoom-in' : ''}`}
        onClick={lightbox ? () => setOpen(indexOf(it)) : undefined}
      />
    </figure>
  );

  return (
    <div ref={ref} className={className}>
      <div className="flex flex-col" style={{ gap }}>
        {rows.map((row, ri) => {
          if (row.type === 'single') {
            const it = row.item;
            // On phones every single photo goes full width (except small ones).
            const pct = narrow ? (it.size === 'small' ? 60 : 100) : SIZE_WIDTH[it.size] || 100;
            return (
              <div key={it.id} className={justify[it.align] || justify.center} style={{ width: `${pct}%` }}>
                {tile(it, { width: '100%', height: Math.min((width * pct) / 100 / it.photo.ratio, window.innerHeight * 0.9) })}
                {it.caption && <figcaption className={`mt-3 font-display text-base italic text-ink/70 ${textAlign[it.align]}`}>{it.caption}</figcaption>}
              </div>
            );
          }
          // Exact pixel sizes: every photo in a row shares one height, and the
          // widths (ratio × height) add up to the row width.
          const rowW = (width * row.widthPct) / 100;
          const rowH = (rowW - gap * (row.items.length - 1)) / row.ratioSum;
          return (
            <div key={ri} className="mx-auto flex items-start" style={{ gap, width: rowW }}>
              {row.items.map((it) => tile(it, { width: it.photo.ratio * rowH, height: rowH, flex: 'none' }))}
            </div>
          );
        })}
      </div>
      {lightbox && open > -1 && <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(-1)} />}
    </div>
  );
}
