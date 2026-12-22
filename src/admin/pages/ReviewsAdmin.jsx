import { useState } from 'react';
import { api, useApi } from '../../lib/api';
import { Badge, Button, Field, Modal, PageHeader, inputCls, useToast } from '../ui';
import PhotoField from '../components/PhotoField';
import Toggle from '../components/Toggle';
import { shortDate } from '../erp/util';

const BLANK = { name: '', event: '', location: '', rating: 5, text: '', date: '', photoId: null, approved: true, featured: false };

export default function ReviewsAdmin() {
  const { data, loading, setData, reload } = useApi('/admin/reviews');
  const [edit, setEdit] = useState(null);
  const toast = useToast();

  async function save(r) {
    try {
      if (r.id) await api(`/admin/reviews/${r.id}`, { method: 'PUT', body: r });
      else await api('/admin/reviews', { method: 'POST', body: r });
      setEdit(null);
      reload();
      toast('Review saved');
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  async function quick(r, patch) {
    const out = await api(`/admin/reviews/${r.id}`, { method: 'PUT', body: { ...r, ...patch } });
    setData((l) => l.map((x) => (x.id === r.id ? { ...x, ...out } : x)));
    toast(patch.approved === true ? 'Published on the website' : patch.approved === false ? 'Hidden' : 'Saved');
  }
  async function remove(r) {
    if (!window.confirm(`Delete the review from ${r.name}?`)) return;
    await api(`/admin/reviews/${r.id}`, { method: 'DELETE' });
    setData((l) => l.filter((x) => x.id !== r.id));
  }

  return (
    <>
      <PageHeader
        title="Reviews"
        subtitle="Couples can leave a review from their booking page (send the link from Reminders when everything is delivered). Approve the ones to show on the home page, /reviews and the location pages. You can also add reviews you received elsewhere."
        actions={<Button onClick={() => setEdit(BLANK)}>+ Add review</Button>}
      />
      {loading && !data && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="space-y-3">
        {data?.map((r) => (
          <div key={r.id} className={`rounded-lg border bg-white p-5 ${r.approved ? 'border-stone-200' : 'border-amber-300'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{r.name} <span className="ml-1 text-amber-500">{'★'.repeat(r.rating)}<span className="text-stone-200">{'★'.repeat(5 - r.rating)}</span></span></p>
                <p className="text-xs text-stone-500">{[r.booking || r.event, r.location, shortDate(r.date), r.source === 'client' ? 'from their booking page' : 'added by you'].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {r.featured && <Badge tone="blue">Featured</Badge>}
                {r.approved ? <Badge tone="green">On website</Badge> : <Badge tone="amber">Waiting for approval</Badge>}
              </div>
            </div>
            <p className="mt-3 whitespace-pre-line text-sm text-stone-700">“{r.text}”</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {r.approved ? <Button variant="secondary" onClick={() => quick(r, { approved: false })}>Hide</Button> : <Button onClick={() => quick(r, { approved: true })}>Approve & publish</Button>}
              <Button variant="secondary" onClick={() => quick(r, { featured: !r.featured })}>{r.featured ? 'Unfeature' : 'Feature first'}</Button>
              <Button variant="ghost" onClick={() => setEdit(r)}>Edit</Button>
              <Button variant="ghost" className="text-red-700" onClick={() => remove(r)}>Delete</Button>
            </div>
          </div>
        ))}
      </div>
      {data && !data.length && <p className="py-12 text-center text-sm text-stone-500">No reviews yet.</p>}
      {edit && <ReviewModal review={edit} onClose={() => setEdit(null)} onSave={save} />}
    </>
  );
}

function ReviewModal({ review, onClose, onSave }) {
  const [f, setF] = useState(review);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  return (
    <Modal title={review.id ? 'Edit review' : 'Add review'} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => onSave(f)}>Save</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Names"><input className={inputCls} value={f.name} onChange={set('name')} placeholder="Anna & Rahul" /></Field>
          <Field label="Rating">
            <select className={inputCls} value={f.rating} onChange={(e) => setF({ ...f, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select>
          </Field>
          <Field label="Event"><input className={inputCls} value={f.event} onChange={set('event')} placeholder="Wedding" /></Field>
          <Field label="Place" hint="Shown on that place's location page."><input className={inputCls} value={f.location} onChange={set('location')} placeholder="Kochi, Kerala" /></Field>
          <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={set('date')} /></Field>
        </div>
        <Field label="Review"><textarea className={inputCls} rows={5} value={f.text} onChange={set('text')} /></Field>
        <PhotoField label="Photo of the couple (optional)" value={f.photoId} onChange={set('photoId')} aspect="1/1" />
        <div className="flex flex-wrap gap-6">
          <Toggle checked={f.approved} onChange={set('approved')} label="Show on website" />
          <Toggle checked={f.featured} onChange={set('featured')} label="Feature first" />
        </div>
      </div>
    </Modal>
  );
}
