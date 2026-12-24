import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import Photo from '../../components/site/Photo';
import { Loading, ErrorState } from '../../components/site/Status';
import { ContactStudio, fmtDate, usePrivatePage } from './common';

const keyFor = (token) => `sw_gallery_${token}`;

// Warm the cache with the copy the lightbox would show for this photo on this screen.
function preload(p) {
  if (!p?.variants?.length) return;
  const need = window.innerWidth * (window.devicePixelRatio || 1); // matches sizes="100vw"
  const v = p.variants.find((x) => x.w >= need);
  new Image().src = v ? v.url : p.url;
}

async function load(token) {
  const key = sessionStorage.getItem(keyFor(token)) || '';
  const res = await fetch(`/api/client/gallery/${token}`, { headers: key ? { 'x-gallery-key': key } : {} });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, key };
}

export default function GalleryPage() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });
  usePrivatePage(state.data?.title ? `${state.data.title} · ${state.data.business?.name || ''}` : 'Gallery');

  const reload = useCallback(() => load(token).then((r) => setState({ loading: false, ...r })), [token]);
  useEffect(() => {
    reload();
  }, [reload]);

  if (state.loading) return <Loading className="min-h-screen" />;
  if (state.status === 401) return <Unlock token={token} title={state.data.title} business={state.data.business} onUnlocked={reload} />;
  if (state.status !== 200) return <ErrorState error={{ status: state.status === 410 ? 0 : 404, message: state.data.error }} title={state.status === 410 ? 'Gallery expired' : 'Link not found'} />;
  return <Gallery token={token} g={state.data} gkey={state.key} />;
}

function Unlock({ token, title, business, onUnlocked }) {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const { key } = await api(`/client/gallery/${token}/unlock`, { method: 'POST', body: { password } });
      sessionStorage.setItem(keyFor(token), key);
      onUnlocked();
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-sand/40 px-6 pt-20">
      <form onSubmit={submit} className="w-full max-w-md bg-white p-10 text-center shadow-sm">
        <p className="eyebrow mb-3">Private gallery</p>
        <h1 className="font-display text-4xl">{title}</h1>
        <p className="mt-4 font-light text-ink/60">Enter the password the studio gave you.</p>
        <input type="password" className="field mt-8 text-center" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        {err && <p className="mt-3 text-sm text-red-700">{err}</p>}
        <button className="btn-solid mt-8" disabled={busy || !password}>{busy ? 'Opening…' : 'Open gallery'}</button>
        <div className="mt-8"><ContactStudio business={business} text="Lost the password? Ask us" /></div>
      </form>
    </div>
  );
}

function Gallery({ token, g, gkey }) {
  const [favs, setFavs] = useState(new Set(g.favourites));
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [submitted, setSubmitted] = useState(g.favouritesSubmittedAt);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const headers = gkey ? { 'x-gallery-key': gkey } : {};
  const list = useMemo(() => (filter === 'favourites' ? g.photos.filter((p) => favs.has(p.id)) : g.photos), [filter, g.photos, favs]);
  const dl = (q) => `/api/client/gallery/${token}/download?${new URLSearchParams({ ...(gkey ? { key: gkey } : {}), ...q })}`;

  async function toggle(p) {
    const on = !favs.has(p.id);
    const next = new Set(favs);
    on ? next.add(p.id) : next.delete(p.id);
    setFavs(next);
    setMsg('');
    const res = await fetch(`/api/client/gallery/${token}/favourite`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ photoId: p.id, on }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(data.error || 'Could not save that.');
      setFavs(new Set(favs));
    } else setFavs(new Set(data.favourites));
  }
  async function submit() {
    const res = await fetch(`/api/client/gallery/${token}/submit`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ note }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setSubmitted(data.favouritesSubmittedAt);
    else setMsg(data.error || 'Could not send.');
  }

  useEffect(() => {
    if (open === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') setOpen((i) => (i + 1) % list.length);
      if (e.key === 'ArrowLeft') setOpen((i) => (i - 1 + list.length) % list.length);
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, list.length]);

  const current = open !== null ? list[open] : null;
  useEffect(() => {
    if (open === null || list.length < 2) return;
    preload(list[(open + 1) % list.length]);
    preload(list[(open - 1 + list.length) % list.length]);
  }, [open, list]);
  return (
    <div className="bg-ivory pb-24">
      <header className="relative flex min-h-[70vh] items-end justify-center overflow-hidden bg-ink px-6 pb-16 text-center text-white">
        {g.cover && <Photo photo={g.cover} eager className="absolute inset-0 h-full w-full object-cover opacity-60" />}
        <div className="relative">
          <p className="eyebrow mb-4 !text-gold-light">{g.business.name}</p>
          <h1 className="font-display text-4xl sm:text-5xl md:text-7xl">{g.title}</h1>
          <p className="mt-4 text-sm uppercase tracking-[0.25em] text-white/70">{g.photos.length} photograph{g.photos.length === 1 ? '' : 's'}{g.expiresAt && ` · available until ${fmtDate(g.expiresAt)}`}</p>
        </div>
      </header>
      {g.message && <p className="mx-auto max-w-2xl px-6 pt-14 text-center font-display text-2xl italic leading-snug text-ink/80">{g.message}</p>}

      <div className="sticky top-[60px] z-30 mt-10 border-y border-ink/10 bg-ivory/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 text-[11px] uppercase tracking-[0.2em] md:px-8">
          <div className="flex gap-5">
            <button onClick={() => setFilter('all')} className={filter === 'all' ? 'border-b border-gold' : 'text-ink/50'}>All ({g.photos.length})</button>
            <button onClick={() => setFilter('favourites')} className={filter === 'favourites' ? 'border-b border-gold' : 'text-ink/50'}>♥ Favourites ({favs.size}{g.favouritesLimit ? ` of ${g.favouritesLimit}` : ''})</button>
          </div>
          {g.allowDownload && (
            <div className="flex flex-wrap gap-4">
              {filter === 'favourites' && favs.size > 0 ? (
                <a href={dl({ only: 'favourites' })} className="hover:text-gold">Download favourites</a>
              ) : (
                Array.from({ length: g.parts }, (_, i) => <a key={i} href={dl({ part: i + 1 })} className="hover:text-gold">{g.parts > 1 ? `Download part ${i + 1}/${g.parts}` : 'Download all'}</a>)
              )}
            </div>
          )}
        </div>
      </div>
      {msg && <p className="mt-4 text-center text-sm text-red-700">{msg}</p>}

      <div className="mx-auto mt-8 max-w-7xl columns-2 gap-2 px-2 md:columns-3 md:gap-4 md:px-8 xl:columns-4">
        {list.map((p, i) => (
          <figure key={p.id} className="group relative mb-2 break-inside-avoid md:mb-4">
            <button className="block w-full" onClick={() => setOpen(i)} aria-label="Open photo">
              <Photo photo={p} className="w-full" sizes="(min-width:1280px) 25vw, (min-width:768px) 33vw, 50vw" />
            </button>
            <div className="absolute bottom-2 right-2 flex gap-1.5">
              {g.allowDownload && (
                <a href={dl({ photo: p.id })} className="hidden h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60 group-hover:flex" aria-label="Download photo" title="Download">↓</a>
              )}
              <button onClick={() => toggle(p)} className={`flex h-9 w-9 items-center justify-center rounded-full text-lg backdrop-blur ${favs.has(p.id) ? 'bg-white text-red-600' : 'bg-black/40 text-white hover:bg-black/60'}`} aria-pressed={favs.has(p.id)} aria-label="Favourite">{favs.has(p.id) ? '♥' : '♡'}</button>
            </div>
          </figure>
        ))}
      </div>
      {filter === 'favourites' && !favs.size && <p className="py-20 text-center text-ink/60">Tap ♡ on the photos you love. Your favourites help us design your album.</p>}

      {favs.size > 0 && (
        <section className="mx-auto mt-16 max-w-2xl px-6 text-center">
          <p className="eyebrow mb-3">Your selection</p>
          {submitted ? (
            <p className="font-light text-ink/70">You sent us your {favs.size} favourites on {fmtDate(submitted.slice(0, 10))}. Changed your mind? Update the hearts and send again.</p>
          ) : (
            <p className="font-light text-ink/70">Happy with your {favs.size} favourites? Send them to us for your album.</p>
          )}
          <textarea className="field mt-6" rows={2} placeholder="Anything we should know? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn-solid mt-6" onClick={submit}>{submitted ? 'Send updated selection' : `Send my ${favs.size} favourites`}</button>
        </section>
      )}
      <div className="mt-16"><ContactStudio business={g.business} /></div>

      {current && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95" onClick={() => setOpen(null)} role="dialog" aria-modal="true">
          <Photo photo={current} key={current.id} eager className="max-h-[88vh] max-w-[92vw] object-contain fade-in" onClick={(e) => e.stopPropagation()} />
          <span className="absolute left-6 top-5 text-xs tracking-widest text-white/60">{open + 1} / {list.length}</span>
          <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-4" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => toggle(current)} className={`rounded-full px-5 py-2 text-sm ${favs.has(current.id) ? 'bg-white text-red-600' : 'bg-white/10 text-white'}`}>{favs.has(current.id) ? '♥ Favourite' : '♡ Add to favourites'}</button>
            {g.allowDownload && <a href={dl({ photo: current.id })} className="rounded-full bg-white/10 px-5 py-2 text-sm text-white">↓ Download</a>}
          </div>
          <button className="absolute right-5 top-3 p-2 text-4xl font-light text-white/70 hover:text-white" onClick={() => setOpen(null)} aria-label="Close">×</button>
          {list.length > 1 && (
            <>
              <button className="absolute left-1 top-1/2 -translate-y-1/2 p-4 text-3xl text-white/70 hover:text-white" onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + list.length) % list.length); }} aria-label="Previous">‹</button>
              <button className="absolute right-1 top-1/2 -translate-y-1/2 p-4 text-3xl text-white/70 hover:text-white" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % list.length); }} aria-label="Next">›</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
