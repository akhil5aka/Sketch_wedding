import { useState } from 'react';
import { api } from '../../lib/api';
import { useAdminData } from '../AdminData';
import { Button, Card, Field, Modal, PageHeader, Segmented, inputCls, useToast } from '../ui';
import Uploader from '../components/Uploader';
import PhotoThumb, { OrientationBadge } from '../components/PhotoThumb';
import { ratioAdvice } from '../../shared/sections';

export default function MediaPage() {
  const { photos, setPhotos, reloadPhotos, loading } = useAdminData();
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [alt, setAlt] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(new Set());

  const list = photos.filter((p) =>
    filter === 'all' ? true : filter === 'unused' ? !p.usedIn.length : filter === 'landscape' ? ['landscape', 'panorama'].includes(p.orientation) : p.orientation === filter,
  );

  const openPhoto = (p) => {
    if (selectMode) {
      const s = new Set(selected);
      s.has(p.id) ? s.delete(p.id) : s.add(p.id);
      return setSelected(s);
    }
    setOpen(p);
    setAlt(p.alt || '');
  };

  async function saveAlt() {
    await api(`/admin/photos/${open.id}`, { method: 'PATCH', body: { alt } });
    setPhotos((l) => l.map((p) => (p.id === open.id ? { ...p, alt } : p)));
    toast('Description saved');
    setOpen(null);
  }

  async function remove(ids) {
    const used = photos.filter((p) => ids.includes(p.id) && p.usedIn.length);
    const msg = used.length
      ? `${used.length} of these photo(s) are in use (e.g. ${used[0].usedIn.slice(0, 3).join(', ')}). They will be removed from those places too. Delete permanently?`
      : `Delete ${ids.length} photo(s) permanently?`;
    if (!window.confirm(msg)) return;
    for (const id of ids) await api(`/admin/photos/${id}`, { method: 'DELETE' });
    toast(`Deleted ${ids.length} photo(s)`);
    setOpen(null);
    setSelected(new Set());
    setSelectMode(false);
    reloadPhotos();
  }

  return (
    <>
      <PageHeader
        title="Media library"
        subtitle="Every uploaded photo, with its shape detected automatically. Use photos from here in site sections, stories and blog posts."
        actions={
          selectMode ? (
            <>
              <Button variant="danger" disabled={!selected.size} onClick={() => remove([...selected])}>Delete {selected.size || ''}</Button>
              <Button variant="secondary" onClick={() => { setSelectMode(false); setSelected(new Set()); }}>Cancel</Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setSelectMode(true)}>Select multiple</Button>
          )
        }
      />
      <Uploader />
      <Card className="mt-6" title={`${list.length} photos`} actions={<Segmented value={filter} onChange={setFilter} options={[['all', 'All'], ['landscape', 'Landscape'], ['portrait', 'Portrait'], ['square', 'Square'], ['unused', 'Unused']]} />}>
        {loading ? <p className="text-sm text-stone-500">Loading…</p> : null}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
          {list.map((p) => (
            <PhotoThumb key={p.id} photo={p} selected={selected.has(p.id)} onClick={() => openPhoto(p)}>
              {p.usedIn.length > 0 && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1.5 text-[10px] text-white">used ×{p.usedIn.length}</span>}
            </PhotoThumb>
          ))}
        </div>
      </Card>

      {open && (
        <Modal
          title="Photo details"
          onClose={() => setOpen(null)}
          footer={
            <>
              <Button variant="danger" className="mr-auto" onClick={() => remove([open.id])}>Delete</Button>
              <Button variant="secondary" onClick={() => setOpen(null)}>Close</Button>
              <Button onClick={saveAlt}>Save</Button>
            </>
          }
        >
          <img src={open.url} alt={open.alt} className="mb-4 max-h-80 w-full rounded object-contain bg-stone-100" />
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-stone-500">
            <OrientationBadge photo={open} /> {open.width} × {open.height}px
          </div>
          <p className="mb-4 rounded bg-stone-50 px-3 py-2 text-xs text-stone-600">{ratioAdvice(open.ratio)}</p>
          <Field label="Description (alt text)" hint="Read by screen readers and search engines, e.g. “Bride laughing during haldi”.">
            <input className={inputCls} value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={200} />
          </Field>
          <div className="mt-4 text-sm">
            <p className="font-medium text-stone-700">Used in</p>
            {open.usedIn.length ? (
              <ul className="mt-1 list-disc pl-5 text-stone-600">{open.usedIn.map((u, i) => <li key={i}>{u}</li>)}</ul>
            ) : (
              <p className="text-stone-500">Not used anywhere yet.</p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
