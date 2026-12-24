import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, useToast } from '../ui';

const LOCATION = [
  ['s3', 'Cloudflare R2 / S3'],
  ['cloudinary', 'Cloudinary'],
  ['blob', 'Vercel Blob'],
  ['local', "Server's disk"],
  ['web', 'Other web links'],
  ['bundled', 'Built into the site'],
];
const TONE = { ok: 'text-emerald-600', warn: 'text-amber-600', block: 'text-red-600' };

// Where photos are stored, whether that survives restarts, and moving photos
// still on the server's disk to cloud storage. Owner only (hidden otherwise).
export default function StorageCard() {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [moving, setMoving] = useState(null);
  useEffect(() => {
    api('/admin/storage').then(setS).catch(() => {});
  }, []);
  if (!s) return null;

  async function move() {
    const total = { moved: 0, failed: 0, errors: [] };
    setMoving(total);
    try {
      // Each call runs ~20 s; keep going while it makes progress.
      for (;;) {
        const r = await api('/admin/storage/move', { method: 'POST' });
        total.moved += r.moved;
        total.failed = r.failed;
        total.errors = r.errors || [];
        setMoving({ ...total, remaining: r.remaining });
        setS(r.status);
        if (!r.remaining || !r.moved) break;
      }
      toast(total.failed ? `Moved ${total.moved}; ${total.failed} could not be moved` : `Moved ${total.moved} photos`, total.failed ? 'error' : undefined);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setMoving(null);
    }
  }

  const risk = (r, name) => (
    <li className="flex gap-3 py-2">
      <span className={TONE[r.level]}>{r.level === 'ok' ? '●' : '▲'}</span>
      <span>
        <strong className="font-medium">{name}</strong>: <span className="text-stone-600">{r.label}</span>
        <span className={`block ${r.level === 'ok' ? 'text-stone-500' : TONE[r.level]}`}>{r.reason}</span>
      </span>
    </li>
  );
  const sameDriver = s.photos.driver === s.galleries.driver;
  return (
    <Card
      title="Photo storage"
      actions={s.canMove && s.toMove > 0 && (
        <Button variant="secondary" onClick={move} disabled={Boolean(moving)}>
          {moving ? `Moving… ${moving.moved} done${moving.remaining ? `, ${moving.remaining} left` : ''}` : `Move ${s.toMove} photo${s.toMove === 1 ? '' : 's'} to cloud storage`}
        </Button>
      )}
    >
      <ul className="divide-y divide-stone-100 text-sm">
        <li className="flex gap-3 py-2">
          <span className="text-emerald-600">●</span>
          <span>
            <strong className="font-medium">Database</strong>:{' '}
            <span className="text-stone-600">{s.database === 'redis' ? 'Upstash Redis' : `a file on the server (${s.dataDir}${s.dataDirFrom !== 'default' ? `, from ${s.dataDirFrom}` : ''})`}</span>
          </span>
        </li>
        {risk(s.photos, sameDriver ? 'Photos (site, Instagram and client galleries)' : 'Site & Instagram photos')}
        {!sameDriver && risk(s.galleries, 'Client gallery photos')}
      </ul>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-stone-500">
        {LOCATION.filter(([k]) => s.counts[k]).map(([k, label]) => (
          <span key={k}>{label}: <strong className="text-stone-700">{s.counts[k]}</strong></span>
        ))}
        {s.counts.originalsLocal > 0 && <span>Originals on the server's disk: <strong className="text-stone-700">{s.counts.originalsLocal}</strong></span>}
        {s.missing > 0 && <span className="text-red-600">Files missing: <strong>{s.missing}</strong></span>}
      </div>
      {s.missing > 0 && (
        <p className="mt-2 text-xs text-stone-500">Missing files were on a disk that was wiped. They are hidden on the site; Instagram photos can be downloaded again (Stories → Instagram → Repair images), others need uploading again.</p>
      )}
      {s.canMove && s.toMove > 0 && !moving && (
        <p className="mt-2 text-xs text-stone-500">{s.toMove} photo{s.toMove === 1 ? ' is' : 's are'} still on the server's disk. Move them to cloud storage so they survive restarts and redeploys (originals stay private). It is safe to run again.</p>
      )}
      {moving?.errors?.length > 0 && <p className="mt-2 text-xs text-red-600">{moving.errors.join(' · ')}</p>}
    </Card>
  );
}
