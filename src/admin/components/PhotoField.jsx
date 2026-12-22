import { useState } from 'react';
import { useAdminData } from '../AdminData';
import { Button } from '../ui';
import PhotoPicker from './PhotoPicker';
import { OrientationBadge } from './PhotoThumb';

// A single-photo chooser (cover, banner).
export default function PhotoField({ label, hint, value, onChange, prefer, aspect = '4/3', contain = false }) {
  const { byId } = useAdminData();
  const [open, setOpen] = useState(false);
  const photo = byId[value];
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-stone-700">{label}</p>
      <div className="overflow-hidden rounded-md border border-stone-200 bg-stone-100" style={{ aspectRatio: aspect }}>
        {photo ? <img src={photo.url} alt="" className={`h-full w-full ${contain ? 'object-contain p-3' : 'object-cover'}`} /> : <div className="flex h-full items-center justify-center text-xs text-stone-400">No photo</div>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => setOpen(true)}>{photo ? 'Change' : 'Choose'}</Button>
        {photo && <Button variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
        {photo && <OrientationBadge photo={photo} />}
      </div>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
      {open && <PhotoPicker prefer={prefer} onClose={() => setOpen(false)} onPick={(p) => { onChange(p.id); setOpen(false); }} />}
    </div>
  );
}
