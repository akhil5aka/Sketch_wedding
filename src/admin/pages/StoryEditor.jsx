import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAdminData } from '../AdminData';
import { STORY_CATEGORIES } from '../../shared/sections';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import PlacementEditor from '../components/PlacementEditor';
import PhotoField from '../components/PhotoField';
import Toggle from '../components/Toggle';

const BLANK = { couple: '', title: '', slug: '', date: '', location: '', category: 'Wedding', excerpt: '', body: '', coverId: null, bannerId: null, gallery: [], published: false };

export default function StoryEditor({ base }) {
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const toast = useToast();
  const { reloadPhotos } = useAdminData();
  const [form, setForm] = useState(isNew ? BLANK : null);
  const [saved, setSaved] = useState(isNew ? BLANK : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) return;
    api(`/admin/stories/${id}`).then((s) => { setForm(s); setSaved(s); }).catch((e) => toast(e.message, 'error'));
  }, [id, isNew, toast]);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedWarning(dirty);
  if (!form) return <p className="text-sm text-stone-500">Loading…</p>;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  async function save(extra = {}) {
    setBusy(true);
    try {
      const body = { ...form, ...extra };
      const s = isNew ? await api('/admin/stories', { method: 'POST', body }) : await api(`/admin/stories/${id}`, { method: 'PUT', body });
      setForm(s);
      setSaved(s);
      toast(s.published ? 'Story saved and live' : 'Draft saved');
      reloadPhotos();
      if (isNew) nav(`${base}/stories/${s.id}`, { replace: true });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete the story "${form.couple}"? Its photos stay in the media library.`)) return;
    await api(`/admin/stories/${id}`, { method: 'DELETE' });
    toast('Story deleted');
    nav(`${base}/stories`);
  }

  return (
    <>
      <PageHeader
        title={isNew ? 'New story' : form.couple || 'Story'}
        subtitle={!isNew && saved.published ? `Live at /story/${saved.slug}` : 'Draft: only visible here until published'}
        actions={
          <>
            {!isNew && saved.published && <a href={`/story/${saved.slug}`} target="_blank" rel="noreferrer"><Button variant="ghost">View ↗</Button></a>}
            {!isNew && <Button variant="danger" onClick={remove}>Delete</Button>}
            <Button onClick={() => save()} disabled={busy || (!dirty && !isNew)}>{busy ? 'Saving…' : 'Save'}</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title="Details">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Couple names *"><input className={inputCls} value={form.couple} onChange={set('couple')} placeholder="Anna & Rahul" /></Field>
              <Field label="Headline"><input className={inputCls} value={form.title} onChange={set('title')} placeholder="A monsoon wedding by the backwaters" /></Field>
              <Field label="Wedding date"><input type="date" className={inputCls} value={form.date} onChange={set('date')} /></Field>
              <Field label="Destination / venue"><input className={inputCls} value={form.location} onChange={set('location')} /></Field>
              <Field label="Category">
                <select className={inputCls} value={form.category} onChange={set('category')}>{STORY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
              </Field>
              <Field label="URL slug" hint="Leave empty to generate from the names."><input className={inputCls} value={form.slug} onChange={set('slug')} /></Field>
              <Field label="Short summary" className="md:col-span-2" hint="Shown on cards and when there is no story text.">
                <textarea className={inputCls} rows={2} value={form.excerpt} onChange={set('excerpt')} />
              </Field>
              <Field label="Story text" className="md:col-span-2" hint='Leave a blank line between paragraphs. Start a line with "## " for a sub-heading.'>
                <textarea className={`${inputCls} font-mono text-[13px]`} rows={10} value={form.body} onChange={set('body')} />
              </Field>
            </div>
          </Card>
          <Card title="Gallery">
            <PlacementEditor kind="gallery" value={form.gallery} onChange={set('gallery')} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Publishing">
            <Toggle checked={form.published} onChange={set('published')} label={form.published ? 'Published (visible on site)' : 'Draft (hidden)'} />
            {form.instagram && (
              <p className="mt-4 border-t border-stone-100 pt-4 text-sm text-stone-600">
                Imported from Instagram{form.instagram.postedAt && ` (posted ${new Date(form.instagram.postedAt).toLocaleDateString()})`}.
                {' '}Check the names, place and text, then publish.
                {form.instagram.permalink && (
                  <a href={form.instagram.permalink} target="_blank" rel="noreferrer" className="mt-1 block text-sky-700 hover:underline">View the post on Instagram ↗</a>
                )}
              </p>
            )}
          </Card>
          <Card title="Images">
            <div className="space-y-5">
              <PhotoField label="Banner (full-screen header)" prefer="landscape" aspect="16/9" value={form.bannerId} onChange={set('bannerId')} hint="Landscape works best." />
              <PhotoField label="Cover (story card)" prefer="portrait" aspect="4/5" value={form.coverId} onChange={set('coverId')} hint="Cards are 4:5 portrait." />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
