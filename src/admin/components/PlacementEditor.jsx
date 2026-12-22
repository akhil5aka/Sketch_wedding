import { useEffect, useState } from 'react';
import { newPlacement } from './placement';
import { useAdminData, withPhotos, stripPhoto } from '../AdminData';
import { autoArrange } from '../../lib/justify';
import { Button, Segmented } from '../ui';
import PhotoPicker from './PhotoPicker';
import PlacementInspector from './PlacementInspector';
import LayoutPreview from './LayoutPreview';
import PhotoThumb from './PhotoThumb';
import { SIZE_LABELS } from '../../shared/sections';

// Edits a list of placements: add, drag to reorder, set layout options,
// and preview the result. `value` holds raw placements (photoId, size, …).
export default function PlacementEditor({ value, onChange, kind = 'gallery', max = 500, prefer, captionLabel }) {
  const { byId } = useAdminData();
  const items = withPhotos(value, byId);
  const [selected, setSelected] = useState(null);
  const [picking, setPicking] = useState(false);
  const [device, setDevice] = useState('desktop');
  const [dragId, setDragId] = useState(null);
  const sel = items.find((x) => x.id === selected) || null;

  useEffect(() => {
    if (selected && !items.some((x) => x.id === selected)) setSelected(null);
  }, [items, selected]);

  const emit = (list) => onChange(list.map(stripPhoto));
  const update = (it) => emit(items.map((x) => (x.id === it.id ? it : x)));
  const remove = (id) => emit(items.filter((x) => x.id !== id));
  const move = (id, dir) => {
    const i = items.findIndex((x) => x.id === id);
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[i], next[j]] = [next[j], next[i]];
    emit(next);
  };
  const dropOn = (targetId) => {
    if (!dragId || dragId === targetId) return;
    const next = items.filter((x) => x.id !== dragId);
    const at = next.findIndex((x) => x.id === targetId);
    next.splice(at, 0, items.find((x) => x.id === dragId));
    emit(next);
    setDragId(null);
  };
  const add = (photos) => {
    const room = Math.max(0, max - items.length);
    const added = photos.slice(0, room).map((p) => newPlacement(p, kind));
    emit(max === 1 ? added : [...items, ...added]);
    if (added[0]) setSelected(added[0].id);
    setPicking(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setPicking(true)} disabled={max !== 1 && items.length >= max}>
          {max === 1 ? (items.length ? 'Replace photo' : 'Choose photo') : '+ Add photos'}
        </Button>
        {kind === 'gallery' && items.length > 2 && (
          <Button variant="secondary" onClick={() => emit(autoArrange(items))} title="Groups landscapes in pairs, portraits in threes and gives panoramas a full row">
            ✦ Auto-arrange by ratio
          </Button>
        )}
        <span className="text-xs text-stone-500">{items.length}{max < 500 ? ` / ${max}` : ''} photo{items.length === 1 && max >= 500 ? '' : 's'}{items.length > 1 ? ' · drag thumbnails to reorder' : ''}</span>
      </div>

      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
          <div className="grid content-start grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-6">
            {items.map((it, i) => (
              <div
                key={it.id}
                draggable
                onDragStart={() => setDragId(it.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dropOn(it.id)}
                className={dragId === it.id ? 'opacity-40' : ''}
              >
                <PhotoThumb photo={it.photo} selected={selected === it.id} onClick={() => setSelected(it.id)}>
                  <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/70 px-1.5 pb-1 pt-4 text-[10px] text-white">
                    <span>#{i + 1}</span>
                    {kind === 'gallery' && <span>{SIZE_LABELS[it.size].split(' ')[0]}{it.size !== 'auto' && it.size !== 'full' ? ` · ${it.align}` : ''}</span>}
                  </div>
                </PhotoThumb>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
            {sel ? (
              <PlacementInspector
                item={sel}
                kind={kind}
                captionLabel={captionLabel}
                onChange={update}
                onRemove={() => remove(sel.id)}
                onMove={items.length > 1 ? (d) => move(sel.id, d) : undefined}
              />
            ) : (
              <p className="py-10 text-center text-sm text-stone-500">Select a photo to set its size, alignment, focal point and caption.</p>
            )}
          </div>
        </div>
      )}

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-stone-800">Live preview</h3>
          <Segmented value={device} onChange={setDevice} options={[['desktop', 'Desktop'], ['mobile', 'Phone']]} />
        </div>
        <LayoutPreview kind={kind} items={items} device={device} />
      </div>

      {picking && <PhotoPicker multiple={max !== 1} prefer={prefer} onPick={(p) => add(Array.isArray(p) ? p : [p])} onClose={() => setPicking(false)} />}
    </div>
  );
}
