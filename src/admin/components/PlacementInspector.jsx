import { Button, Field, Segmented, inputCls } from '../ui';
import FocusPicker from './FocusPicker';
import { OrientationBadge } from './PhotoThumb';
import { ratioAdvice, SIZE_LABELS, SIZES } from '../../shared/sections';

// Controls for one placed photo. `kind` decides which options make sense.
export default function PlacementInspector({ item, kind = 'gallery', onChange, onRemove, onMove, captionLabel }) {
  const p = item.photo;
  const set = (patch) => onChange({ ...item, ...patch });
  const ownRow = item.size !== 'auto' && item.size !== 'full';
  const warnHero = kind === 'slider' && p.orientation === 'portrait';

  return (
    <div className="space-y-4">
      <FocusPicker item={item} onChange={set} />
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <OrientationBadge photo={p} />
        <span>{p.width} × {p.height}px</span>
        <span>· focal point {item.focusX}% / {item.focusY}%</span>
      </div>
      <p className={`rounded-md px-3 py-2 text-xs ${warnHero ? 'bg-amber-50 text-amber-900' : 'bg-stone-50 text-stone-600'}`}>
        {warnHero ? 'This is a portrait photo: in a wide hero most of it will be cropped. Set the focal point carefully or choose a landscape photo. ' : ''}
        {ratioAdvice(p.ratio)}
      </p>

      {kind === 'gallery' && (
        <Field label="Size in the layout">
          <select className={inputCls} value={item.size} onChange={(e) => set({ size: e.target.value })}>
            {SIZES.map((s) => <option key={s} value={s}>{SIZE_LABELS[s]}</option>)}
          </select>
        </Field>
      )}
      {(kind === 'gallery' || kind === 'block') && (ownRow || kind === 'block') && (
        <Field label="Alignment">
          <Segmented value={item.align} onChange={(align) => set({ align })} options={[['left', '⇤ Left'], ['center', 'Center'], ['right', 'Right ⇥']]} />
        </Field>
      )}
      <Field label="Fit" hint={item.fit === 'cover' ? 'Fills the frame; edges may be cropped around the focal point.' : 'Shows the whole photo; may leave empty space.'}>
        <Segmented value={item.fit} onChange={(fit) => set({ fit })} options={[['cover', 'Fill (crop)'], ['contain', 'Show whole photo']]} />
      </Field>
      <Field label={captionLabel || 'Caption (optional)'}>
        <input className={inputCls} value={item.caption} maxLength={300} onChange={(e) => set({ caption: e.target.value })} />
      </Field>
      <div className="flex flex-wrap gap-2 pt-1">
        {onMove && (
          <>
            <Button variant="secondary" onClick={() => onMove(-1)}>← Earlier</Button>
            <Button variant="secondary" onClick={() => onMove(1)}>Later →</Button>
          </>
        )}
        {onRemove && <Button variant="danger" className="ml-auto" onClick={onRemove}>Remove from here</Button>}
      </div>
    </div>
  );
}
