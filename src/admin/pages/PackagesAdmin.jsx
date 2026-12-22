import { useState } from 'react';
import { api, useApi } from '../../lib/api';
import { Badge, Button, Field, Modal, PageHeader, inputCls, useToast } from '../ui';
import PhotoField from '../components/PhotoField';
import Toggle from '../components/Toggle';
import { uid } from '../components/placement';
import { useMoney } from '../erp/util';

const BLANK = { name: '', tagline: '', priceLabel: '', description: '', highlights: [], items: [{ id: uid(), description: '', qty: 1, rate: 0 }], coverId: null, featured: false, published: true };
const cell = 'w-full rounded border border-stone-300 px-2 py-1.5 text-sm';

export default function PackagesAdmin() {
  const { data, loading, reload } = useApi('/admin/packages');
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  const money = useMoney();

  async function save(p) {
    try {
      const body = { ...p, highlights: typeof p.highlights === 'string' ? p.highlights : p.highlights.join('\n') };
      if (p.id) await api(`/admin/packages/${p.id}`, { method: 'PUT', body });
      else await api('/admin/packages', { method: 'POST', body: { ...body, order: (data?.length || 0) + 1 } });
      setEdit(null);
      reload();
      toast('Package saved');
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  async function move(p, dir) {
    const list = data.slice();
    const i = list.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await Promise.all(list.map((x, n) => api(`/admin/packages/${x.id}`, { method: 'PUT', body: { ...x, order: n + 1 } })));
    reload();
  }
  async function remove(p) {
    if (!window.confirm(`Delete the package "${p.name}"?`)) return;
    await api(`/admin/packages/${p.id}`, { method: 'DELETE' });
    reload();
  }

  return (
    <>
      <PageHeader
        title="Packages"
        subtitle="Shown on the /packages page with a “Get a quote” button. The line items are what a quotation is filled with when a couple asks about the package (or when you add it in a quotation). The intro text is under Site text → Packages."
        actions={<><a href="/packages" target="_blank" rel="noreferrer"><Button variant="ghost">View page ↗</Button></a><Button onClick={() => setEdit(BLANK)}>+ New package</Button></>}
      />
      {loading && !data && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((p, i) => (
          <div key={p.id} className="flex flex-col overflow-hidden rounded-lg border border-stone-200 bg-white">
            {p.cover && <img src={p.cover.url} alt="" className="aspect-[3/2] w-full object-cover" />}
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{p.name}</h3>
                <span className="flex gap-1">{p.featured && <Badge tone="blue">Featured</Badge>}{p.published ? <Badge tone="green">Live</Badge> : <Badge>Hidden</Badge>}</span>
              </div>
              <p className="text-sm text-stone-500">{p.tagline}</p>
              <p className="mt-2 font-medium">{p.priceLabel || (p.total ? `From ${money(p.total)}` : 'Price on request')}</p>
              <ul className="mt-2 flex-1 list-inside list-disc text-sm text-stone-600">{p.highlights.slice(0, 5).map((h) => <li key={h}>{h}</li>)}</ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setEdit({ ...p, highlights: p.highlights.join('\n') })}>Edit</Button>
                <Button variant="ghost" onClick={() => move(p, -1)} disabled={i === 0}>↑</Button>
                <Button variant="ghost" onClick={() => move(p, 1)} disabled={i === data.length - 1}>↓</Button>
                <Button variant="ghost" className="ml-auto text-red-700" onClick={() => remove(p)}>Delete</Button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {data && !data.length && <p className="py-12 text-center text-sm text-stone-500">No packages yet. The Packages link appears in the site menu once one is live.</p>}
      {edit && <PackageModal pkg={edit} onClose={() => setEdit(null)} onSave={save} money={money} />}
    </>
  );
}

function PackageModal({ pkg, onClose, onSave, money }) {
  const [f, setF] = useState({ ...pkg, highlights: typeof pkg.highlights === 'string' ? pkg.highlights : pkg.highlights.join('\n') });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const setItem = (id, patch) => setF({ ...f, items: f.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const total = f.items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.rate) || 0), 0);
  return (
    <Modal wide title={pkg.id ? `Edit ${pkg.name}` : 'New package'} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => onSave(f)}>Save</Button></>}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name"><input className={inputCls} value={f.name} onChange={set('name')} placeholder="Signature" /></Field>
            <Field label="Price shown" hint={`Leave empty to show “From ${money(total)}”.`}><input className={inputCls} value={f.priceLabel} onChange={set('priceLabel')} placeholder="From ₹1,50,000" /></Field>
          </div>
          <Field label="Tagline"><input className={inputCls} value={f.tagline} onChange={set('tagline')} placeholder="Wedding day photography & film" /></Field>
          <Field label="Highlights" hint="One per line: shown as a list on the card."><textarea className={inputCls} rows={5} value={f.highlights} onChange={set('highlights')} placeholder={'Two photographers\nCinematic highlight film\n40-sheet album'} /></Field>
          <Field label="More details (optional)"><textarea className={inputCls} rows={3} value={f.description} onChange={set('description')} /></Field>
          <div>
            <div className="mb-1.5 flex items-center justify-between"><span className="text-sm font-medium text-stone-700">Quotation lines</span><span className="text-sm tabular-nums text-stone-600">Total {money(total)}</span></div>
            <div className="space-y-2">
              {f.items.map((i) => (
                <div key={i.id} className="grid grid-cols-[1fr_60px_110px_28px] gap-2">
                  <input className={cell} value={i.description} placeholder="Service" onChange={(e) => setItem(i.id, { description: e.target.value })} />
                  <input className={cell} type="number" min="0" value={i.qty} onChange={(e) => setItem(i.id, { qty: e.target.value })} />
                  <input className={cell} type="number" min="0" value={i.rate} onChange={(e) => setItem(i.id, { rate: e.target.value })} />
                  <button className="text-stone-400 hover:text-red-700" onClick={() => setF({ ...f, items: f.items.filter((x) => x.id !== i.id) })} aria-label="Remove">✕</button>
                </div>
              ))}
              <Button variant="secondary" onClick={() => setF({ ...f, items: [...f.items, { id: uid(), description: '', qty: 1, rate: 0 }] })}>+ Line</Button>
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <PhotoField label="Card photo" value={f.coverId} onChange={set('coverId')} aspect="4/3" />
          <Toggle checked={f.published} onChange={set('published')} label="Show on website" />
          <Toggle checked={f.featured} onChange={set('featured')} label="Highlight as “Most loved”" />
        </div>
      </div>
    </Modal>
  );
}
