import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { Badge, Button, Card, Field, PageHeader, inputCls, useToast } from '../ui';
import Toggle from '../components/Toggle';
import { BookingSelect, ShareBox, plural, shortDate } from '../erp/util';
import { MAX_BYTES, runUpload } from '../lib/uploadQueue';

const ZIP_PART = 100;
const isImage = (f) => f.type.startsWith('image/') || /\.tiff?$/i.test(f.name);
const CLOUDINARY = /^https:\/\/res\.cloudinary\.com\//;
const needsPreviews = (p) => !p.variants?.length && !CLOUDINARY.test(p.url);
// Smallest copy that still looks sharp in a ~200px grid cell on a retina screen.
const thumb = (p) => p.variants?.find((v) => v.w >= 400)?.url || p.url;

function fmtBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.round(n / 1024 ** 2)} MB`;
}
/** "28.4 MB" / "640 KB" for one photo. */
function fmtSize(n) {
  if (!(n > 0)) return '';
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
/** "Original 28.4 MB → client WebP 6.1 MB (21%)" for the admin. */
function sizeLine(p) {
  if (p.needsWebp) return 'Older photo: clients get this same file (no WebP copy yet)';
  const o = fmtSize(p.originalSize);
  const w = fmtSize(p.size);
  if (o && w) return `Original ${o} → client WebP ${w} (${Math.round((100 * p.size) / p.originalSize)}%)`;
  return w ? `Client WebP ${w}` : '';
}
function fmtEta(s) {
  if (s == null || !isFinite(s)) return '';
  if (s < 60) return '~1 min left';
  if (s < 3600) return `~${Math.round(s / 60)} min left`;
  return `~${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min left`;
}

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
  const [previewing, setPreviewing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [failedUploads, setFailedUploads] = useState([]); // [{ file, name, error }] kept for "Retry failed"
  const fileRef = useRef(null);
  const runRef = useRef(null);
  const uploading = !!progress;

  useEffect(() => {
    api(`/admin/galleries/${id}`).then(setG).catch((e) => toast(e.message, 'error'));
  }, [id, toast]);
  useEffect(() => {
    if (!uploading) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploading]);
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
    if (progress) return;
    const all = [...files].filter(isImage);
    if (!all.length) return;
    const tooBig = all.filter((f) => f.size > MAX_BYTES);
    if (tooBig.length) toast(`${plural(tooBig.length, 'file')} over 60 MB skipped: ${tooBig.map((f) => f.name).join(', ')}`, 'error');
    setFailedUploads([]);
    setProgress({ total: all.length, done: 0, failed: 0, converting: 0, uploading: 0, bytesSent: 0, bytesTotal: 1, speed: 0, eta: null });
    const run = runUpload({
      galleryId: id,
      files: all,
      api,
      onUpdate: setProgress,
      onCreated: (created) => setG((x) => ({ ...x, photos: [...x.photos, ...created], photoCount: x.photoCount + created.length })),
    });
    runRef.current = run;
    let out;
    try {
      out = await run.promise;
    } catch (e) {
      out = { done: 0, failed: all.map((f) => ({ file: f, name: f.name, error: e.message })), server: 0 };
    }
    runRef.current = null;
    setProgress(null);
    setFailedUploads(out.failed);
    const n = out.failed.length;
    const server = out.server ? ` (${plural(out.server, 'file')} converted on the server)` : '';
    if (out.cancelled) toast(`Upload cancelled. ${plural(out.done, 'photo')} uploaded, ${n} not uploaded`, n ? 'error' : undefined);
    else toast(n ? `${out.done} uploaded, ${n} failed${server}` : `${plural(out.done, 'photo')} uploaded${server}`, n ? 'error' : undefined);
  }
  function retryFailed() {
    uploadFiles(failedUploads.filter((f) => f.file.size <= MAX_BYTES).map((f) => f.file));
  }
  async function makePreviews() {
    setPreviewing(true);
    try {
      const out = await api(`/admin/galleries/${id}/previews`, { method: 'POST' });
      setG(await api(`/admin/galleries/${id}`));
      toast(out?.updated ? `Previews made for ${plural(out.updated, 'photo')}` : 'All photos already have previews');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setPreviewing(false);
    }
  }
  // Older photos have no WebP copy: clients download the original file itself. Converts in rounds
  // (the server stops after ~20 s each) until none are left.
  async function makeWebpCopies() {
    setConverting(true);
    let updated = 0;
    let failed = 0;
    try {
      for (let round = 0; round < 200; round++) {
        const out = await api(`/admin/galleries/${id}/webp-copies`, { method: 'POST' });
        updated += out?.updated || 0;
        failed += out?.failed || 0;
        setG(await api(`/admin/galleries/${id}`));
        if (!out?.remaining || (!out.updated && out.failed)) break;
      }
      toast(failed ? `WebP copies made for ${plural(updated, 'photo')}, ${failed} failed` : `WebP copies made for ${plural(updated, 'photo')}`, failed ? 'error' : undefined);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setConverting(false);
    }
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
  const missingPreviews = g.photos.filter(needsPreviews).length;
  const missingWebp = g.photos.filter((p) => p.needsWebp).length;
  const uploadLabel = progress && `Uploading ${progress.done}/${progress.total}`;
  const pct = progress ? Math.min(100, Math.round((progress.bytesSent / progress.bytesTotal) * 100)) : 0;
  const uploadDetail =
    progress &&
    [
      uploadLabel,
      `${fmtBytes(progress.bytesSent)} of ${fmtBytes(progress.bytesTotal)}`,
      progress.speed > 0 && `${(progress.speed / 1024 ** 2).toFixed(1)} MB/s`,
      progress.bytesSent >= progress.bytesTotal ? 'Saving…' : fmtEta(progress.eta),
    ]
      .filter(Boolean)
      .join(' · ');
  const retryable = failedUploads.filter((f) => f.file.size <= MAX_BYTES).length;
  const shown = filter === 'favourites' ? g.photos.filter((p) => favs.has(p.id)) : g.photos;
  const message = `Hi ${g.booking?.client?.name?.split(/\s|&/)[0] || ''}! Your photos are ready 📸 Have a look, tap ♡ on your favourites for the album, and download them here:`;

  return (
    <>
      <PageHeader
        title={g.title}
        subtitle={g.booking ? <>For <Link className="underline" to={`${base}/bookings/${g.bookingId}`}>{g.booking.title}</Link> · {plural(g.photoCount, 'photo')} · {plural(g.views, 'view')}</> : `${plural(g.photoCount, 'photo')} · ${plural(g.views, 'view')}`}
        actions={<><Button variant="danger" onClick={remove}>Delete</Button><Button onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? uploadLabel : '+ Upload photos'}</Button></>}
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
                {missingWebp > 0 && (
                  <button className="rounded bg-amber-100 px-2 py-1 text-amber-900 hover:bg-amber-200 disabled:opacity-50" onClick={makeWebpCopies} disabled={converting || previewing || uploading} title={`${plural(missingWebp, 'older photo')} have no compressed WebP copy, so clients download the full original file. This makes the WebP and keeps the original private.`}>
                    {converting ? 'Making WebP copies…' : `Make WebP copies for older photos (${missingWebp})`}
                  </button>
                )}
                {missingPreviews > 0 && (
                  <button className="rounded bg-stone-100 px-2 py-1 hover:bg-stone-200 disabled:opacity-50" onClick={makePreviews} disabled={previewing || uploading} title={`${plural(missingPreviews, 'photo')} load slowly because they have no smaller copies yet`}>
                    {previewing ? 'Making previews…' : `Make previews (${missingPreviews})`}
                  </button>
                )}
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
              {progress && (
                <div className="mb-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs text-stone-600">
                    <span className="min-w-0">{uploadDetail}</span>
                    <button className="shrink-0 rounded bg-stone-100 px-2 py-0.5 hover:bg-stone-200 disabled:opacity-50" onClick={() => runRef.current?.cancel()} disabled={progress.cancelling}>
                      {progress.cancelling ? 'Cancelling…' : 'Cancel'}
                    </button>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded bg-stone-100">
                    <div className="h-full bg-stone-900 transition-[width]" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-stone-500">
                    Converting {progress.converting} · Uploading {progress.uploading} · Done {progress.done} · Failed {progress.failed} · Keep this tab open
                  </p>
                </div>
              )}
              {!progress && failedUploads.length > 0 && (
                <div className="mb-3 rounded border border-red-200 bg-red-50 p-2 text-xs">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-red-800">{plural(failedUploads.length, 'photo')} not uploaded</span>
                    <div className="flex gap-1">
                      {retryable > 0 && <button className="rounded bg-white px-2 py-0.5 font-medium text-stone-900 shadow-sm hover:bg-stone-100" onClick={retryFailed}>Retry failed ({retryable})</button>}
                      <button className="rounded px-2 py-0.5 text-stone-600 hover:bg-white" onClick={() => setFailedUploads([])}>Dismiss</button>
                    </div>
                  </div>
                  <ul className="max-h-40 space-y-0.5 overflow-y-auto text-red-900">
                    {failedUploads.map((f, i) => (
                      <li key={i} className="break-words"><span className="font-medium">{f.name}</span> · {f.error}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!g.photos.length && <p className="py-12 text-center text-sm text-stone-500">Drag the edited photos here, or use “Upload photos”. Up to 60 MB each. Your browser makes the high-quality WebP copies and uploads straight to storage, so keep this tab open until it finishes.</p>}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {shown.map((p) => (
                  <div key={p.id} className="group relative aspect-square overflow-hidden rounded bg-stone-100" title={[p.name, sizeLine(p)].filter(Boolean).join('\n')}>
                    <img src={thumb(p)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    {favs.has(p.id) && <span className="absolute left-1 top-1 rounded-full bg-white px-1.5 text-xs text-red-600">♥</span>}
                    {g.coverId === p.id && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] text-white">Cover</span>}
                    {(p.size > 0 || p.needsWebp) && (
                      <span className={`absolute right-1 top-1 rounded px-1 text-[10px] ${p.needsWebp ? 'bg-amber-100 text-amber-900' : 'bg-black/55 text-white'}`}>
                        {p.needsWebp ? 'No WebP' : `${fmtSize(p.originalSize) ? `${fmtSize(p.originalSize)} → ` : ''}${fmtSize(p.size)}`}
                      </span>
                    )}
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
