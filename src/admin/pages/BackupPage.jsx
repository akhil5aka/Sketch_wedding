import { useRef, useState } from 'react';
import { api, useApi } from '../../lib/api';
import { Button, Card, PageHeader, useToast } from '../ui';

export default function BackupPage() {
  const { data, setData } = useApi('/admin/backup');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const toast = useToast();

  async function runNow() {
    setBusy(true);
    try {
      const out = await api('/admin/backup/run', { method: 'POST' });
      setData((d) => ({ ...d, ...out }));
      toast(out.lastError ? `Backup done with problems: ${out.lastError}` : 'Backup done', out.lastError ? 'error' : undefined);
    } finally {
      setBusy(false);
    }
  }
  async function restore(file) {
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return toast("That file isn't a backup.", 'error');
    }
    const when = parsed.backupMeta?.at ? new Date(parsed.backupMeta.at).toLocaleString() : 'an unknown date';
    if (!window.confirm(`Replace ALL current data (bookings, quotes, payments, stories, settings…) with the backup from ${when}? Anything added since then is lost. Team logins and the Instagram connection are kept.`)) return;
    setBusy(true);
    try {
      await api('/admin/restore', { method: 'POST', body: { data: parsed, confirm: true } });
      toast('Backup restored. Reloading…');
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      toast(e.message, 'error');
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Backup" subtitle="Everything (bookings, quotes, payments, clients, stories, posts, settings) in one file. Photos themselves live in your photo storage (Cloudinary or the server's uploads folder) and aren't in the file." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Automatic backups">
          {data && (
            <div className="space-y-2 text-sm">
              <p>Last backup: <strong>{data.lastAt ? new Date(data.lastAt).toLocaleString() : 'not yet'}</strong></p>
              <p>Runs daily to: {data.where.length ? data.where.join(', ') : <span className="text-amber-700">nowhere yet (see below)</span>}.</p>
              {data.lastError && <p className="text-red-700">Last problem: {data.lastError}</p>}
              <p className="pt-2 text-xs text-stone-500">
                Daily copies go to Cloudinary as private files when photo storage is on Cloudinary (one per weekday), and to the server disk when the data is stored there. With email set up (SMTP_URL), a copy is emailed every Monday. Download one yourself now and then too.
              </p>
              <Button variant="secondary" className="mt-2" onClick={runNow} disabled={busy}>Back up now</Button>
            </div>
          )}
        </Card>
        <Card title="Download or restore">
          <div className="space-y-4 text-sm">
            {data && <p className="text-stone-600">{Object.entries(data.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}</p>}
            <a href="/api/admin/backup/download"><Button>Download backup file</Button></a>
            <p className="text-xs text-stone-500">Keep it private: it has your clients' contact details. Passwords and the Instagram key are left out.</p>
            <div className="border-t border-stone-100 pt-4">
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { restore(e.target.files[0]); e.target.value = ''; }} />
              <Button variant="danger" onClick={() => fileRef.current?.click()} disabled={busy}>Restore from a backup file…</Button>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
