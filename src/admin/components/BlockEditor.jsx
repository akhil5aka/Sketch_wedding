import { useState } from 'react';
import { useAdminData, withPhotos, stripPhoto } from '../AdminData';
import { Button, inputCls } from '../ui';
import PhotoPicker from './PhotoPicker';
import PlacementInspector from './PlacementInspector';
import PlacementEditor from './PlacementEditor';
import { newPlacement, uid } from './placement';
import Blocks from '../../components/site/Blocks';

const LABEL = { heading: 'Heading', paragraph: 'Paragraph', quote: 'Quote', image: 'Image', gallery: 'Gallery' };

function AddBar({ onAdd }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {['paragraph', 'heading', 'image', 'gallery', 'quote'].map((t) => (
        <button key={t} type="button" onClick={() => onAdd(t)} className="rounded border border-dashed border-stone-300 px-2.5 py-1 text-xs text-stone-600 hover:border-stone-500 hover:text-stone-900">
          + {LABEL[t]}
        </button>
      ))}
    </div>
  );
}

export default function BlockEditor({ value, onChange }) {
  const { byId } = useAdminData();
  const [picking, setPicking] = useState(null); // index to insert an image block at
  const [preview, setPreview] = useState(false);

  const update = (id, patch) => onChange(value.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const remove = (id) => onChange(value.filter((b) => b.id !== id));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = value.slice();
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const insert = (at, type) => {
    if (type === 'image') return setPicking(at);
    const block = { id: uid(), type, text: '', ...(type === 'quote' ? { cite: '' } : {}), ...(type === 'gallery' ? { items: [] } : {}) };
    const next = value.slice();
    next.splice(at, 0, block);
    onChange(next);
  };

  // Resolve photos so the preview uses the same renderer as the live site.
  const resolved = value
    .map((b) => {
      if (b.type === 'image') return byId[b.item.photoId] ? { ...b, item: { ...b.item, photo: byId[b.item.photoId] } } : null;
      if (b.type === 'gallery') return { ...b, items: withPhotos(b.items, byId) };
      return b;
    })
    .filter(Boolean);

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button variant="secondary" onClick={() => setPreview(!preview)}>{preview ? 'Back to editing' : 'Preview post'}</Button>
      </div>
      {preview ? (
        <div className="rounded-md border border-stone-200 bg-[#faf7f2] px-6 py-10 md:px-28">
          <Blocks blocks={resolved} />
        </div>
      ) : (
        <div className="space-y-3">
          {value.map((b, i) => (
            <div key={b.id} className="group rounded-md border border-stone-200 bg-white">
              <div className="flex items-center justify-between border-b border-stone-100 px-3 py-1.5">
                <span className="text-xs font-medium uppercase tracking-wide text-stone-400">{LABEL[b.type]}</span>
                <div className="flex gap-1 text-xs">
                  <button className="rounded px-1.5 py-0.5 text-stone-500 hover:bg-stone-100" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                  <button className="rounded px-1.5 py-0.5 text-stone-500 hover:bg-stone-100" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                  <button className="rounded px-1.5 py-0.5 text-red-600 hover:bg-red-50" onClick={() => remove(b.id)}>Delete</button>
                </div>
              </div>
              <div className="p-3">
                {b.type === 'heading' && <input className={`${inputCls} text-lg font-semibold`} placeholder="Section heading" value={b.text} onChange={(e) => update(b.id, { text: e.target.value })} />}
                {b.type === 'paragraph' && <textarea className={inputCls} rows={4} placeholder="Write something…" value={b.text} onChange={(e) => update(b.id, { text: e.target.value })} />}
                {b.type === 'quote' && (
                  <div className="grid gap-2">
                    <textarea className={`${inputCls} italic`} rows={2} placeholder="Quote" value={b.text} onChange={(e) => update(b.id, { text: e.target.value })} />
                    <input className={inputCls} placeholder="Who said it (optional)" value={b.cite} onChange={(e) => update(b.id, { cite: e.target.value })} />
                  </div>
                )}
                {b.type === 'image' && byId[b.item.photoId] && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_1fr]">
                    <PlacementInspector
                      kind="block"
                      item={{ ...b.item, photo: byId[b.item.photoId] }}
                      onChange={(it) => update(b.id, { item: stripPhoto(it) })}
                    />
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-stone-500">Size in the post</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[['full', 'Full width (wider than text)'], ['large', 'Large · 75%'], ['medium', 'Medium · 50%'], ['small', 'Small · 33%']].map(([s, l]) => (
                          <button key={s} type="button" onClick={() => update(b.id, { item: { ...b.item, size: s } })} className={`rounded border px-2 py-1 text-xs ${b.item.size === s ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300'}`}>{l}</button>
                        ))}
                      </div>
                      <p className="text-xs text-stone-500">Small or medium images aligned left/right let the following text wrap beside them on desktop.</p>
                    </div>
                  </div>
                )}
                {b.type === 'gallery' && <PlacementEditor kind="gallery" max={100} value={b.items} onChange={(items) => update(b.id, { items })} />}
              </div>
              <div className="hidden border-t border-stone-100 px-3 py-2 group-hover:block group-focus-within:block">
                <AddBar onAdd={(t) => insert(i + 1, t)} />
              </div>
            </div>
          ))}
          <div className="rounded-md border border-dashed border-stone-300 p-3">
            <p className="mb-2 text-xs text-stone-500">Add a block at the end</p>
            <AddBar onAdd={(t) => insert(value.length, t)} />
          </div>
        </div>
      )}
      {picking !== null && (
        <PhotoPicker
          onClose={() => setPicking(null)}
          onPick={(p) => {
            const next = value.slice();
            next.splice(picking, 0, { id: uid(), type: 'image', item: stripPhoto(newPlacement(p, 'block')) });
            onChange(next);
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}
