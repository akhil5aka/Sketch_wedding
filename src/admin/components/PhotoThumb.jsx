import { Badge } from '../ui';
import { ratioLabel } from '../../shared/sections';

const tone = { portrait: 'blue', landscape: 'amber', panorama: 'green', square: 'stone' };

export function OrientationBadge({ photo }) {
  return <Badge tone={tone[photo.orientation]}>{photo.orientation} · {ratioLabel(photo.width, photo.height)}</Badge>;
}

export default function PhotoThumb({ photo, selected, onClick, children, square = true }) {
  return (
    <div
      onClick={onClick}
      className={`group relative overflow-hidden rounded-md border bg-stone-100 ${onClick ? 'cursor-pointer' : ''} ${
        selected ? 'border-stone-900 ring-2 ring-stone-900' : 'border-stone-200'
      }`}
    >
      <img src={photo.url} alt={photo.alt} loading="lazy" className={`w-full ${square ? 'aspect-square object-cover' : ''}`} />
      <div className="absolute left-1.5 top-1.5"><OrientationBadge photo={photo} /></div>
      {selected && <div className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-xs text-white">✓</div>}
      {children}
    </div>
  );
}
