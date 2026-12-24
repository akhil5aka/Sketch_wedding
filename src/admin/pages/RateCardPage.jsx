import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { Button, Card, Field, PageHeader, inputCls, useToast, useUnsavedWarning } from '../ui';
import { uid } from '../components/placement';
import { UNITS } from '../../shared/quote';

const cell = 'w-full min-w-0 rounded border border-stone-300 px-2 py-1.5 text-sm';

// Default costs for crew and albums, the section names offered in the
// quotation editor and the default profit margin.
export default function RateCardPage({ base }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/admin/erp/quote-setup').then((r) => { setForm(r); setSaved(r); }).catch((e) => toast(e.message, 'error'));
  }, [toast]);
  const dirty = form && JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedWarning(!!dirty);
  if (!form) return <p className="text-sm text-stone-500">Loading…</p>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setRow = (key, id, patch) => set({ [key]: form[key].map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const removeRow = (key, id) => set({ [key]: form[key].filter((x) => x.id !== id) });

  async function save() {
    setBusy(true);
    try {
      const out = await api('/admin/erp/quote-setup', { method: 'PUT', body: { ...form, sections: typeof form.sections === 'string' ? form.sections.split('\n') : form.sections } });
      setForm(out);
      setSaved(out);
      toast('Rate card saved');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const sectionList = Array.isArray(form.sections) ? form.sections : form.sections.split('\n').map((x) => x.trim()).filter(Boolean);

  return (
    <>
      <PageHeader
        title="Rate card"
        subtitle="What crew, services and albums cost you. These are the defaults when you add them to a quotation; you can still change any cost on a quotation."
        actions={
          <>
            <Link to={`${base}/quotes`}><Button variant="secondary">← Quotations</Button></Link>
            <Button onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Card title="Crew & services" actions={<Button variant="secondary" onClick={() => set({ crew: [...form.crew, { id: uid(), name: '', unit: 'day', cost: 0, section: sectionList[1] || sectionList[0] || '' }] })}>+ Add</Button>}>
            <div className="space-y-2">
              <div className="hidden grid-cols-[minmax(0,1fr)_100px_110px_minmax(0,180px)_28px] gap-2 text-xs font-medium uppercase text-stone-500 md:grid"><span>Role / service</span><span>Per</span><span>Cost</span><span>Usually in</span><span /></div>
              {form.crew.map((c) => (
                <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_28px] items-center gap-2 border-b border-stone-100 pb-3 md:grid-cols-[minmax(0,1fr)_100px_110px_minmax(0,180px)_28px] md:border-0 md:pb-0">
                  <input className={`${cell} col-span-2 md:col-span-1`} aria-label="Role or service" placeholder="e.g. Candid photographer" value={c.name} onChange={(e) => setRow('crew', c.id, { name: e.target.value })} />
                  <button className="row-span-1 text-stone-400 hover:text-red-700 md:order-last" onClick={() => removeRow('crew', c.id)} aria-label="Remove">✕</button>
                  <select className={cell} aria-label="Charged per" value={c.unit} onChange={(e) => setRow('crew', c.id, { unit: e.target.value })}>{UNITS.map((u) => <option key={u} value={u}>per {u}</option>)}</select>
                  <input className={cell} type="number" min="0" aria-label="Cost" value={c.cost} onChange={(e) => setRow('crew', c.id, { cost: e.target.value })} />
                  <select className={`${cell} col-span-2 md:col-span-1`} aria-label="Usual section" value={c.section} onChange={(e) => setRow('crew', c.id, { section: e.target.value })}>
                    <option value="">Any section</option>
                    {sectionList.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Album types" actions={<Button variant="secondary" onClick={() => set({ albums: [...form.albums, { id: uid(), name: '', cost: 0 }] })}>+ Add</Button>}>
            <div className="space-y-2">
              {form.albums.map((a) => (
                <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_110px_28px] items-center gap-2">
                  <input className={cell} aria-label="Album type" placeholder="e.g. Premium album (40 sheets)" value={a.name} onChange={(e) => setRow('albums', a.id, { name: e.target.value })} />
                  <input className={cell} type="number" min="0" aria-label="Cost" value={a.cost} onChange={(e) => setRow('albums', a.id, { cost: e.target.value })} />
                  <button className="text-stone-400 hover:text-red-700" onClick={() => removeRow('albums', a.id)} aria-label="Remove">✕</button>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Defaults">
            <div className="grid gap-4">
              <Field label="Default profit margin %" hint="Added on top of cost for new custom quotations.">
                <input className={inputCls} type="number" min="0" value={form.margin} onChange={(e) => set({ margin: e.target.value })} />
              </Field>
              <Field label="Sections" hint="One per line. New quotations start with these.">
                <textarea className={inputCls} rows={5} value={Array.isArray(form.sections) ? form.sections.join('\n') : form.sections} onChange={(e) => set({ sections: e.target.value })} />
              </Field>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
