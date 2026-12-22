import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAdminData } from '../AdminData';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import BlockEditor from '../components/BlockEditor';
import PhotoField from '../components/PhotoField';
import Toggle from '../components/Toggle';
import { uid } from '../components/placement';

const blank = () => ({ title: '', slug: '', excerpt: '', coverId: null, tags: [], blocks: [{ id: uid(), type: 'paragraph', text: '' }], published: false, publishedAt: null });

export default function PostEditor({ base }) {
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const toast = useToast();
  const { reloadPhotos } = useAdminData();
  const [form, setForm] = useState(isNew ? blank : null);
  const [saved, setSaved] = useState(null);
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) return;
    api(`/admin/posts/${id}`).then((p) => { setForm(p); setSaved(p); setTags(p.tags.join(', ')); }).catch((e) => toast(e.message, 'error'));
  }, [id, isNew, toast]);

  const current = form && { ...form, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) };
  const dirty = isNew || JSON.stringify(current) !== JSON.stringify(saved);
  useUnsavedWarning(dirty && !!form);
  if (!form) return <p className="text-sm text-stone-500">Loading…</p>;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  async function save() {
    if (!form.title.trim()) return toast('Give the post a title first', 'error');
    setBusy(true);
    try {
      const p = isNew ? await api('/admin/posts', { method: 'POST', body: current }) : await api(`/admin/posts/${id}`, { method: 'PUT', body: current });
      setForm(p);
      setSaved(p);
      setTags(p.tags.join(', '));
      toast(p.published ? 'Post saved and live' : 'Draft saved');
      reloadPhotos();
      if (isNew) nav(`${base}/posts/${p.id}`, { replace: true });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${form.title}"? This cannot be undone.`)) return;
    await api(`/admin/posts/${id}`, { method: 'DELETE' });
    toast('Post deleted');
    nav(`${base}/posts`);
  }

  return (
    <>
      <PageHeader
        title={isNew ? 'New post' : form.title || 'Post'}
        subtitle={!isNew && saved?.published ? `Live at /blog/${saved.slug}` : 'Draft: only visible here until published'}
        actions={
          <>
            {!isNew && saved?.published && <a href={`/blog/${saved.slug}`} target="_blank" rel="noreferrer"><Button variant="ghost">View ↗</Button></a>}
            {!isNew && <Button variant="danger" onClick={remove}>Delete</Button>}
            <Button onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <input className="w-full border-0 bg-transparent p-0 font-display text-3xl focus:outline-none focus:ring-0" placeholder="Post title" value={form.title} onChange={set('title')} />
            <textarea className="mt-3 w-full resize-none border-0 bg-transparent p-0 text-stone-600 focus:outline-none focus:ring-0" rows={2} placeholder="Short summary shown on blog cards…" value={form.excerpt} onChange={set('excerpt')} />
          </Card>
          <Card title="Content">
            <BlockEditor value={form.blocks} onChange={set('blocks')} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Publishing">
            <div className="space-y-4">
              <Toggle checked={form.published} onChange={set('published')} label={form.published ? 'Published' : 'Draft'} />
              {form.published && (
                <Field label="Publish date">
                  <input type="date" className={inputCls} value={(form.publishedAt || new Date().toISOString()).slice(0, 10)} onChange={(e) => set('publishedAt')(e.target.value)} />
                </Field>
              )}
              <Field label="Tags" hint="Comma separated, e.g. Tips, Planning"><input className={inputCls} value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
              <Field label="URL slug" hint="Leave empty to generate from the title."><input className={inputCls} value={form.slug} onChange={set('slug')} /></Field>
            </div>
          </Card>
          <Card title="Cover image">
            <PhotoField label="Shown on cards and at the top of the post" prefer="landscape" aspect="3/2" value={form.coverId} onChange={set('coverId')} />
          </Card>
        </div>
      </div>
    </>
  );
}
