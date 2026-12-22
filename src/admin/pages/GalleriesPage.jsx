import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useApi } from '../../lib/api';
import { Badge, Button, Field, Modal, PageHeader, inputCls, useToast } from '../ui';
import { BookingSelect, shortDate } from '../erp/util';

export default function GalleriesPage({ base }) {
  const { data, loading } = useApi('/admin/galleries');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', bookingId: null });
  const nav = useNavigate();
  const toast = useToast();

  async function create() {
    try {
      const g = await api('/admin/galleries', { method: 'POST', body: form });
      nav(`${base}/galleries/${g.id}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  return (
    <>
      <PageHeader
        title="Client galleries"
        subtitle="Deliver photos privately: one link per gallery, an optional password, downloads, and favourites the couple picks for their album."
        actions={<Button onClick={() => setCreating(true)}>+ New gallery</Button>}
      />
      {loading && !data && <p className="text-sm text-stone-500">Loading…</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.map((g) => (
          <Link key={g.id} to={`${base}/galleries/${g.id}`} className="overflow-hidden rounded-lg border border-stone-200 bg-white hover:border-stone-400">
            <div className="aspect-[3/2] bg-stone-100">{g.cover && <img src={g.cover.url} alt="" className="h-full w-full object-cover" loading="lazy" />}</div>
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="truncate font-semibold">{g.title}</h3>
                {g.published ? <Badge tone="green">Shared</Badge> : <Badge>Draft</Badge>}
              </div>
              <p className="mt-1 text-sm text-stone-500">
                {g.photoCount} photo{g.photoCount === 1 ? '' : 's'}
                {g.favourites.length > 0 && ` · ♥ ${g.favourites.length}`}
                {g.views > 0 && ` · ${g.views} view${g.views === 1 ? '' : 's'}`}
                {g.hasPassword && ' · 🔒'}
              </p>
              {g.favouritesSubmittedAt && <p className="mt-1 text-xs font-medium text-emerald-700">Selection received {shortDate(g.favouritesSubmittedAt.slice(0, 10))}</p>}
            </div>
          </Link>
        ))}
      </div>
      {data && !data.length && <p className="py-12 text-center text-sm text-stone-500">No galleries yet. Create one for a booking, upload the edited photos, then share the link.</p>}
      {creating && (
        <Modal title="New gallery" onClose={() => setCreating(false)} footer={<><Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button onClick={create}>Create</Button></>}>
          <div className="space-y-4">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-stone-700">Booking</span>
              <BookingSelect className={inputCls} value={form.bookingId} onChange={(v) => setForm({ ...form, bookingId: v })} />
              <span className="mt-1 block text-xs text-stone-500">Linked galleries also appear on the couple's booking page.</span>
            </div>
            <Field label="Title" hint="Leave empty to use the booking name."><input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Anna & Rahul: Wedding" /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
