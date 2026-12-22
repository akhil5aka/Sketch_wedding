import { useState } from 'react';
import { api, useApi } from '../../lib/api';
import { Badge, Button, Card, PageHeader, inputCls, useToast } from '../ui';

export default function LocationsAdmin() {
  const { data, loading, reload, setData } = useApi('/admin/locations');
  const [name, setName] = useState('');
  const toast = useToast();

  async function save(l, patch) {
    try {
      await api(`/admin/locations/${l.slug}`, { method: 'PUT', body: patch });
      setData((list) => list.map((x) => (x.slug === l.slug ? { ...x, ...patch } : x)));
      toast('Saved');
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  async function add(e) {
    e.preventDefault();
    try {
      await api('/admin/locations', { method: 'POST', body: { name } });
      setName('');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  async function remove(l) {
    if (!window.confirm(`Remove ${l.name}?`)) return;
    await api(`/admin/locations/${l.slug}`, { method: 'DELETE' });
    reload();
  }

  return (
    <>
      <PageHeader
        title="Location pages"
        subtitle="Each place you've photographed a wedding in gets its own page, “Wedding photographer in <place>”, built from your published stories (their Destination field) and reviews. These pages help couples searching for a photographer in that place find you. Add an intro in your own words for each: unique text ranks better."
      />
      <Card title="Add a place you cover" className="mb-6">
        <form onSubmit={add} className="flex gap-2">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Munnar" />
          <Button type="submit" disabled={!name.trim()}>Add</Button>
        </form>
        <p className="mt-2 text-xs text-stone-500">For places with no published story yet. Write an intro so the page has something useful on it.</p>
      </Card>
      {loading && !data && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="space-y-4">
        {data?.map((l) => (
          <Card
            key={l.slug}
            title={<>{l.name} <span className="ml-2 font-normal text-stone-500">{l.stories} stor{l.stories === 1 ? 'y' : 'ies'}</span></>}
            actions={
              <>
                {l.hidden ? <Badge>Hidden</Badge> : <a href={`/wedding-photographer/${l.slug}`} target="_blank" rel="noreferrer" className="text-sm text-sky-700 hover:underline">/wedding-photographer/{l.slug} ↗</a>}
                <Button variant="ghost" onClick={() => save(l, { hidden: !l.hidden })}>{l.hidden ? 'Show' : 'Hide'}</Button>
                {l.custom && <Button variant="ghost" className="text-red-700" onClick={() => remove(l)}>Remove</Button>}
              </>
            }
          >
            <textarea
              className={inputCls}
              rows={3}
              defaultValue={l.intro}
              placeholder={`Intro for couples getting married in ${l.name}: the venues you know there, the light, what makes weddings there special… (leave empty for an automatic one)`}
              onBlur={(e) => e.target.value !== l.intro && save(l, { intro: e.target.value })}
            />
          </Card>
        ))}
      </div>
    </>
  );
}
