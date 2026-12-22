import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAdminData } from '../AdminData';
import { SECTIONS } from '../../shared/sections';
import { Button, Card, PageHeader, useToast, useUnsavedWarning } from '../ui';
import PlacementEditor from '../components/PlacementEditor';

export default function SectionsPage() {
  const toast = useToast();
  const { reloadPhotos } = useAdminData();
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState(null);
  const [key, setKey] = useState('home-hero');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/admin/sections').then((d) => {
      setData(d);
      setSaved(d);
    });
  }, []);

  const dirty = data && saved && JSON.stringify(data[key]) !== JSON.stringify(saved[key]);
  const anyDirty = data && saved && JSON.stringify(data) !== JSON.stringify(saved);
  useUnsavedWarning(anyDirty);

  async function save() {
    setSaving(true);
    try {
      const items = await api(`/admin/sections/${key}`, { method: 'PUT', body: { items: data[key] } });
      setData((d) => ({ ...d, [key]: items }));
      setSaved((s) => ({ ...s, [key]: items }));
      toast(`${SECTIONS[key].label} saved: live on the site now`);
      reloadPhotos();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!data) return <p className="text-sm text-stone-500">Loading…</p>;
  const def = SECTIONS[key];
  const changed = (k) => JSON.stringify(data[k]) !== JSON.stringify(saved[k]);

  return (
    <>
      <PageHeader title="Site photos & layout" subtitle="Choose which photos appear where on the website, in what order, and how each one is sized, aligned and cropped." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        <nav className="space-y-1">
          {Object.entries(SECTIONS).map(([k, s]) => (
            <button
              key={k}
              onClick={() => setKey(k)}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${key === k ? 'bg-white font-medium shadow-sm ring-1 ring-stone-200' : 'text-stone-600 hover:bg-white/60'}`}
            >
              <span>{s.label}</span>
              <span className="text-xs text-stone-400">{changed(k) ? '●' : data[k].length}</span>
            </button>
          ))}
          <p className="px-3 pt-3 text-xs text-stone-500">Story galleries are edited on each story. Blog images are placed inside each post.</p>
        </nav>
        <Card
          title={def.label}
          actions={
            <>
              {dirty && <Button variant="ghost" onClick={() => setData((d) => ({ ...d, [key]: saved[key] }))}>Discard changes</Button>}
              <Button onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : dirty ? 'Save & publish' : 'Saved'}</Button>
            </>
          }
        >
          <p className="mb-5 text-sm text-stone-600">{def.description}</p>
          <PlacementEditor
            key={key}
            kind={def.kind}
            max={def.max}
            prefer={def.prefer}
            captionLabel={def.kind === 'slider' ? 'Slide text (shown under the title)' : undefined}
            value={data[key]}
            onChange={(items) => setData((d) => ({ ...d, [key]: items }))}
          />
        </Card>
      </div>
    </>
  );
}
