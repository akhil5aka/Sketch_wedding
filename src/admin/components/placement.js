import { suggestedSize } from '../../shared/sections';

export const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);

export function newPlacement(photo, kind = 'gallery') {
  return {
    id: uid(),
    photoId: photo.id,
    photo,
    size: kind === 'gallery' ? suggestedSize(photo.ratio) : kind === 'block' ? 'medium' : 'full',
    align: 'center',
    fit: 'cover',
    focusX: 50,
    focusY: 50,
    caption: '',
  };
}
