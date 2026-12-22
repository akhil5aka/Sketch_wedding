import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Badge, Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import { uid } from '../components/placement';
import { thumb } from '../../components/site/video/youtube';
import YouTubeBackground from '../../components/site/video/YouTubeBackground';

const idFrom = (v) => {
  const m = String(v || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : /^[\w-]{11}$/.test(String(v).trim()) ? String(v).trim() : null;
};

export default function VideosPage() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [saved, setSaved] = useState(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    api('/admin/videos').then((v) => { setList(v); setSaved(v); });
  }, []);
  const dirty = list && JSON.stringify(list) !== JSON.stringify(saved);
  useUnsavedWarning(dirty);
  if (!list) return <p className="text-sm text-stone-500">Loading…</p>;

  const update = (id, patch) => setList((l) => l.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  const only = (id, flag) => setList((l) => l.map((v) => ({ ...v, [flag]: v.id === id ? !v[flag] : false })));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };

  function add(e) {
    e.preventDefault();
    const ids = link.split(/[\s,]+/).map(idFrom).filter(Boolean);
    if (!ids.length) return toast('Paste a YouTube link, e.g. https://youtu.be/abc123XYZ00', 'error');
    setList((l) => [...l, ...ids.map((youtubeId) => ({ id: uid(), youtubeId, title: '', description: '', group: l[0]?.group || 'Cinematic Moments', featured: !l.length, hero: false }))]);
    setLink('');
  }

  async function save() {
    setBusy(true);
    try {
      const v = await api('/admin/videos', { method: 'PUT', body: { items: list } });
      setList(v);
      setSaved(v);
      toast('Videos saved: live on the site now');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const groups = [...new Set(list.map((v) => v.group).filter(Boolean))];

  return (
    <>
      <PageHeader
        title="Videos"
        subtitle="Wedding films from YouTube. The Featured film autoplays (muted, looping) across the home page; you can also put one behind the hero. Every film appears on the Films page, grouped by section."
        actions={<Button onClick={save} disabled={!dirty || busy}>{busy ? 'Saving…' : dirty ? 'Save & publish' : 'Saved'}</Button>}
      />
      <Card className="mb-6">
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input className={`${inputCls} min-w-[260px] flex-1`} placeholder="Paste YouTube links (one or many): https://www.youtube.com/watch?v=…" value={link} onChange={(e) => setLink(e.target.value)} />
          <Button type="submit">+ Add video</Button>
        </form>
        <p className="mt-2 text-xs text-stone-500">Titles are filled in from YouTube automatically when you save (you can edit them). Unlisted videos work; private ones don't.</p>
      </Card>

      <div className="space-y-3">
        {list.map((v, i) => (
          <div key={v.id} className="grid grid-cols-1 gap-4 rounded-lg border border-stone-200 bg-white p-4 md:grid-cols-[220px_1fr_auto]">
            <button type="button" className="relative aspect-video overflow-hidden rounded bg-stone-900" onClick={() => setPreview(preview === v.id ? null : v.id)} title="Preview autoplay">
              {preview === v.id ? <YouTubeBackground videoId={v.youtubeId} /> : <img src={thumb(v.youtubeId)} alt="" className="h-full w-full object-cover" />}
              <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1.5 text-[10px] text-white">{preview === v.id ? 'stop preview' : '▶ preview'}</span>
            </button>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Title" className="sm:col-span-2">
                <input className={inputCls} value={v.title} placeholder="(fetched from YouTube on save)" onChange={(e) => update(v.id, { title: e.target.value })} />
              </Field>
              <Field label="Section on the Films page">
                <input className={inputCls} list="video-groups" value={v.group} onChange={(e) => update(v.id, { group: e.target.value })} />
              </Field>
              <Field label="Upload date (optional, helps Google)">
                <input type="date" className={inputCls} value={v.uploadDate || ''} onChange={(e) => update(v.id, { uploadDate: e.target.value })} />
              </Field>
              <Field label="Short description (optional, helps Google)" className="sm:col-span-2">
                <input className={inputCls} value={v.description} onChange={(e) => update(v.id, { description: e.target.value })} />
              </Field>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button type="button" onClick={() => only(v.id, 'featured')} className={`rounded-md border px-3 py-1.5 text-xs font-medium ${v.featured ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-stone-300 text-stone-600'}`}>
                  {v.featured ? '★ Featured autoplay film' : '☆ Make featured autoplay film'}
                </button>
                <button type="button" onClick={() => only(v.id, 'hero')} className={`rounded-md border px-3 py-1.5 text-xs font-medium ${v.hero ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-stone-300 text-stone-600'}`}>
                  {v.hero ? '▣ Playing behind home hero' : '▢ Play behind home hero'}
                </button>
                <a className="self-center text-xs text-stone-500 hover:underline" href={`https://www.youtube.com/watch?v=${v.youtubeId}`} target="_blank" rel="noreferrer">Open on YouTube ↗</a>
              </div>
            </div>
            <div className="flex gap-1 md:flex-col">
              <Button variant="ghost" onClick={() => move(i, -1)} aria-label="Move up">↑</Button>
              <Button variant="ghost" onClick={() => move(i, 1)} aria-label="Move down">↓</Button>
              <Button variant="danger" onClick={() => setList((l) => l.filter((x) => x.id !== v.id))}>Delete</Button>
            </div>
          </div>
        ))}
        {!list.length && <p className="rounded-lg border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500">No videos yet. Paste a YouTube link above.</p>}
      </div>
      <datalist id="video-groups">{[...groups, 'Cinematic Moments', 'Through the Film Lens', 'Highlights', 'Pre-Wedding Films'].filter((g, i, a) => a.indexOf(g) === i).map((g) => <option key={g} value={g} />)}</datalist>
      {list.length > 0 && !list.some((v) => v.featured) && <p className="mt-3 text-xs text-stone-500"><Badge tone="amber">tip</Badge> No featured film chosen: the first video will autoplay on the home page.</p>}
    </>
  );
}
