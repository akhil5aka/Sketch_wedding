import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { Badge, Button, Card, Field, PageHeader, inputCls, useToast } from '../ui';
import Toggle from '../components/Toggle';
import { BookingSelect, ShareBox, plural, shortDate } from '../erp/util';

const BATCH = 4;
const ZIP_PART = 100;
const isImage = (f) => f.type.startsWith('image/') || /\.tiff?$/i.test(f.name);

/** One link per zip part (the server zips 100 originals per part). */
function OriginalsZip({ id, count, parts, only, label, children }) {
  const n = parts || Math.ceil(count / ZIP_PART);
  if (!count || !n) return null;
  const href = (part) => `/api/admin/galleries/${id}/originals.zip?${new URLSearchParams({ ...(only ? { only } : {}), ...(n > 1 ? { part } : {}) })}`;
  return Array.from({ length: n }, (_, i) => (
    <a key={i} href={href(i + 1)} download>
      {children(n > 1 ? `${label} · Part ${i + 1} of ${n}` : label)}
    </a>
  ));
}

export default function GalleryEditor({ base }) {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [g, setG] = useState(null);
  const [progress, setProgress] = useState(null);
  const [password, setPassword] = useState('');
  const [filter, setFilter] = useState('all');
  const fileRef = useRef(null);

  useEffect(() => {
    api(`/admin/galleries/${id}`).then(setG).catch((e) => toast(e.message, 'error'));
  }, [id, toast]);
  if (!g) return <p className="text-sm text-stone-500">Loading…</p>;

  const url = `${window.location.origin}/gallery/${g.token}`;
  async function update(patch, msg = 'Saved') {
    try {
      const out = await api(`/admin/galleries/${id}`, { method: 'PUT', body: patch });
      setG((x) => ({ ...x, ...out }));
      toast(msg);
      return out;
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  async function uploadFiles(files) {
    const list = [...files].filter(isImage);
    if (!list.length) return;
    let done = 0;
    const failed = [];
    setProgress({ done, total: list.length });
    for (let i = 0; i < list.length; i += BATCH) {
      const form = new FormData();
      for (const f of list.slice(i, i + BATCH)) form.append('files', f);
      try {
        const res = await api(`/admin/galleries/${id}/photos`, { method: 'POST', form });
        setG((x) => ({ ...x, photos: [...x.photos, ...res.created], photoCount: x.photoCount + res.created.length }));
        failed.push(...res.failed);
      } catch (e) {
        failed.push(...list.slice(i, i + BATCH).map((f) => f.name));
        if (e.status === 413) toast('A file is over 60 MB and was skipped', 'error');
      }
      done = Math.min(list.length, i + BATCH);
      setProgress({ done, total: list.length });
    }
    setProgress(null);
    toast(failed.length ? `${list.length - failed.length} uploaded, ${failed.length} failed` : `${list.length} photos uploaded`, failed.length ? 'error' : undefined);
  }
  async function removePhoto(p) {
    if (!window.confirm('Delete this photo from the gallery?')) return;
    await api(`/admin/galleries/${id}/photos/${p.id}`, { method: 'DELETE' });
    setG((x) => ({ ...x, photos: x.photos.filter((y) => y.id !== p.id), photoCount: x.photoCount - 1, favourites: x.favourites.filter((f) => f !== p.id) }));
  }
  async function remove() {
    if (!window.confirm(`Delete "${g.title}" and all ${plural(g.photoCount, 'photo')} in it? The link stops working.`)) return;
    await api(`/admin/galleries/${id}`, { method: 'DELETE' });
    toast('Gallery deleted');
    nav(`${base}/galleries`);
  }
  const favs = new Set(g.favourites);
  const shown = filter === 'favourites' ? g.photos.filter((p) => favs.has(p.id)) : g.photos;
  const message = `Hi ${g.booking?.client?.name?.split(/\s|&/)[0] || ''}! Your photos are ready 📸 Have a look, tap ♡ on your favourites for the album, and download them here:`;

  return (
    <>
      <PageHeader
        title={g.title}
        subtitle={g.booking ? <>For <Link className="underline" to={`${base}/bookings/${g.bookingId}`}>{g.booking.title}</Link> · {plural(g.photoCount, 'photo')} · {plural(g.views, 'view')}</> : `${plural(g.photoCount, 'photo')} · ${plural(g.views, 'view')}`}
        actions={<><Button variant="danger" onClick={remove}>Delete</Button><Button onClick={() => fileRef.current?.click()} disabled={!!progress}>{progress ? `Uploading ${progress.done}/${progress.total}…` : '+ Upload photos'}</Button></>}
      />
      <input ref={fileRef} type="file" accept="image/*,.tif,.tiff" multiple className="hidden" onChange={(e) => { uploadFiles(e.target.files); e.target.value = ''; }} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {g.favouritesSubmittedAt && (
            <Card
              title={`♥ The couple's selection: ${g.favourites.length} photos`}
              actions={
                <div className="flex flex-wrap justify-end gap-2">
                  <OriginalsZip id={id} count={g.favourites.length} parts={g.favouriteParts} only="favourites" label={`Download originals (${g.favourites.length})`}>
                    {(text) => <Button>{text}</Button>}
                  </OriginalsZip>
                  <a href={`/api/admin/galleries/${id}/favourites.txt`}><Button variant="secondary">Download file list</Button></a>
                </div>
              }
            >
              <p className="text-sm text-stone-600">Sent {shortDate(g.favouritesSubmittedAt.slice(0, 10))}.{g.favouritesNote && <> Their note: “{g.favouritesNote}”</>}</p>
              <p className="mt-1 text-xs text-stone-500">The zip has the original high-quality files exactly as you uploaded them (same format, untouched). The file list has the original file names, ready to find the photos in Lightroom or your editing folder.</p>
            </Card>
          )}
          <Card
            title="Photos"
            actions={g.photos.length > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-1 text-xs">
                <OriginalsZip id={id} count={g.photos.length} label="All originals">
                  {(text) => <span className="rounded px-2 py-1 text-stone-600 underline hover:bg-stone-100">↓ {text}</span>}
                </OriginalsZip>
                {g.favourites.length > 0 && (
                  <>
                <button className={`rounded px-2 py-1 ${filter === 'all' ? 'bg-stone-900 text-white' : 'bg-stone-100'}`} onClick={() => setFilter('all')}>All</button>
                <button className={`rounded px-2 py-1 ${filter === 'favourites' ? 'bg-stone-900 text-white' : 'bg-stone-100'}`} onClick={() => setFilter('favourites')}>♥ Favourites ({g.favourites.length})</button>
                    {filter === 'favourites' && (
                      <OriginalsZip id={id} count={g.favourites.length} parts={g.favouriteParts} only="favourites" label="Download originals">
                        {(text) => <span className="rounded px-2 py-1 font-medium text-stone-900 underline hover:bg-stone-100">↓ {text}</span>}
                      </OriginalsZip>
                    )}
                  </>
                )}
              </div>
            )}
          >
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); uploadFiles(e.dataTransfer.files); }}
              className="rounded-md border-2 border-dashed border-stone-200 p-3"
            >
              {!g.photos.length && <p className="py-12 text-center text-sm text-stone-500">Drag the edited photos here, or use “Upload photos”. Up to 60 MB each. Clients see and download a high-quality WebP copy; your originals stay private and can be downloaded here.</p>}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {shown.map((p) => (
                  <div key={p.id} className="group relative aspect-square overflow-hidden rounded bg-stone-100">
                    <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    {favs.has(p.id) && <span className="absolute left-1 top-1 rounded-full bg-white px-1.5 text-xs text-red-600">♥</span>}
                    {g.coverId === p.id && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] text-white">Cover</span>}
                    <div className="absolute inset-x-0 bottom-0 flex flex-wrap justify-end gap-1 bg-gradient-to-t from-black/60 p-1 sm:hidden sm:group-hover:flex">
                      {p.hasOriginal && <a className="rounded bg-white/90 px-1.5 text-[11px]" href={`/api/admin/galleries/${id}/photos/${p.id}/original`} download title={`Download the original${p.originalExt ? ` (.${p.originalExt})` : ''}`}>Original</a>}
                      <button className="rounded bg-white/90 px-1.5 text-[11px]" onClick={() => update({ coverId: p.id }, 'Cover set')}>Cover</button>
                      <button className="rounded bg-white/90 px-1.5 text-[11px] text-red-700" onClick={() => removePhoto(p)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Share">
            <div className="mb-4 flex items-center justify-between">
              <Toggle checked={g.published} onChange={(v) => update({ published: v }, v ? 'Gallery is live' : 'Gallery hidden')} label={g.published ? 'Link is live' : 'Hidden (draft)'} />
              {g.published ? <Badge tone="green">Live</Badge> : <Badge>Draft</Badge>}
            </div>
            {g.published ? <ShareBox url={url} phone={g.booking?.client?.phone} email={g.booking?.client?.email} message={message} subject={`Your photos: ${g.title}`} /> : <p className="text-sm text-stone-500">Upload the photos, then switch the link on to share it.</p>}
            {g.published && <Button variant="ghost" className="mt-3 !px-0 text-xs" onClick={() => window.confirm('Make a new link? The old one stops working.') && update({ newLink: true }, 'New link created')}>Make a new link</Button>}
          </Card>
          <Card title="Access & downloads">
            <div className="space-y-4">
              <div>
                <p className="mb-1.5 text-sm font-medium text-stone-700">Password {g.hasPassword && <Badge tone="green">set</Badge>}</p>
                <div className="flex gap-2">
                  <input className={inputCls} type="text" placeholder={g.hasPassword ? 'New password' : 'Optional'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
                  <Button variant="secondary" disabled={password.length < 4} onClick={() => update({ password }, 'Password set').then(() => setPassword(''))}>Set</Button>
                </div>
                {g.hasPassword && <button className="mt-1 text-xs text-stone-500 underline" onClick={() => update({ password: null }, 'Password removed')}>Remove password</button>}
                <p className="mt-1 text-xs text-stone-500">Send the password separately from the link.</p>
              </div>
              <Toggle checked={g.allowDownload} onChange={(v) => update({ allowDownload: v })} label="Allow downloads (single photos and zip)" />
              <p className="-mt-2 text-xs text-stone-500">Clients download WebP copies. Originals are only available here.</p>
              <Field label="Favourites limit" hint="0 = no limit. E.g. 60 for a 30-sheet album.">
                <input type="number" min="0" className={inputCls} defaultValue={g.favouritesLimit} onBlur={(e) => Number(e.target.value) !== g.favouritesLimit && update({ favouritesLimit: Number(e.target.value) })} />
              </Field>
              <Field label="Available until" hint="Optional. The link stops working after this date.">
                <input type="date" className={inputCls} defaultValue={g.expiresAt} onBlur={(e) => e.target.value !== g.expiresAt && update({ expiresAt: e.target.value })} />
              </Field>
            </div>
          </Card>
          <Card title="Details">
            <div className="space-y-4">
              <Field label="Title"><input className={inputCls} defaultValue={g.title} onBlur={(e) => e.target.value.trim() && e.target.value !== g.title && update({ title: e.target.value })} /></Field>
              <div>
                <span className="mb-1.5 block text-sm font-medium text-stone-700">Booking</span>
                <BookingSelect className={inputCls} value={g.bookingId} onChange={(v) => update({ bookingId: v })} />
              </div>
              <Field label="Welcome note" hint="Shown at the top of the gallery."><textarea className={inputCls} rows={3} defaultValue={g.message} onBlur={(e) => e.target.value !== g.message && update({ message: e.target.value })} placeholder="It was an honour to be part of your day…" /></Field>
              {g.favourites.length > 0 && <Button variant="ghost" className="!px-0 text-xs" onClick={() => window.confirm("Clear the couple's favourites?") && update({ clearFavourites: true }, 'Favourites cleared').then(() => setG((x) => ({ ...x, favourites: [] })))}>Clear favourites</Button>}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
