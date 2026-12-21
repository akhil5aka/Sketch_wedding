import { useState } from 'react';
import { useAdminData } from '../AdminData';
import { Button, Modal, Segmented } from '../ui';
import PhotoThumb from './PhotoThumb';
import Uploader from './Uploader';

// Modal to choose one or many photos from the library (or upload new ones).
export default function PhotoPicker({ multiple = false, onPick, onClose, prefer, title }) {
  const { photos } = useAdminData();
  const [sel, setSel] = useState([]);
  const [filter, setFilter] = useState(prefer || 'all');
  const [q, setQ] = useState('');

  const list = photos.filter((p) => {
    if (filter === 'landscape' && !['landscape', 'panorama'].includes(p.orientation)) return false;
    if (filter === 'portrait' && p.orientation !== 'portrait') return false;
    if (filter === 'unused' && p.usedIn?.length) return false;
    if (q && !(p.alt || '').toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const toggle = (p) => {
    if (!multiple) return setSel([p]);
    setSel((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]));
  };

  return (
    <Modal
      wide
      title={title || (multiple ? 'Choose photos' : 'Choose a photo')}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto self-center text-sm text-stone-500">{sel.length} selected</span>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!sel.length} onClick={() => onPick(multiple ? sel : sel[0])}>{multiple ? `Add ${sel.length || ''}` : 'Use photo'}</Button>
        </>
      }
    >
      <Uploader compact onUploaded={(created) => setSel((s) => (multiple ? [...s, ...created] : created.slice(0, 1)))} />
      <div className="my-4 flex flex-wrap items-center gap-3">
        <Segmented value={filter} onChange={setFilter} options={[['all', 'All'], ['landscape', 'Landscape'], ['portrait', 'Portrait'], ['unused', 'Not used yet']]} />
        <input className="rounded-md border border-stone-300 px-3 py-1.5 text-sm" placeholder="Search by description…" value={q} onChange={(e) => setQ(e.target.value)} />
        {multiple && list.length > 0 && <Button variant="ghost" onClick={() => setSel(list)}>Select all shown</Button>}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
        {list.map((p) => (
          <PhotoThumb key={p.id} photo={p} selected={sel.some((x) => x.id === p.id)} onClick={() => toggle(p)} />
        ))}
      </div>
      {!list.length && <p className="py-10 text-center text-sm text-stone-500">No photos match. Upload some above.</p>}
    </Modal>
  );
}
