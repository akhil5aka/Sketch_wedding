// Click (or drag) on the photo to choose the point that must stay visible
// when the photo is cropped to fit a frame (hero, cards, banners).
export default function FocusPicker({ item, onChange }) {
  const p = item.photo;
  const set = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * 100);
    const y = Math.round(((e.clientY - r.top) / r.height) * 100);
    onChange({ focusX: Math.max(0, Math.min(100, x)), focusY: Math.max(0, Math.min(100, y)) });
  };
  return (
    <div
      className="relative cursor-crosshair select-none overflow-hidden rounded-md bg-stone-200"
      onClick={set}
      onMouseMove={(e) => e.buttons === 1 && set(e)}
      title="Click to set the focal point"
    >
      <img src={p.url} alt="" draggable={false} className="block max-h-80 w-full object-contain" />
      <div
        className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.5)]"
        style={{ left: `${item.focusX}%`, top: `${item.focusY}%` }}
      >
        <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
      </div>
    </div>
  );
}
