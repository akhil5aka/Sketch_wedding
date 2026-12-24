import { useState } from 'react';
import { api, useApi } from '../../lib/api';
import { STORY_CATEGORIES } from '../../shared/sections';
import { Badge, Button, Card, Field, Modal, Segmented, inputCls, useToast } from '../ui';
import Toggle from './Toggle';

function ago(iso) {
  if (!iso) return 'never';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString();
}

export default function InstagramPanel({ onImported }) {
  const toast = useToast();
  const { data: status, setData } = useApi('/admin/instagram');
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);

  // Repair / likes / fill: one at a time, each ends with a toast.
  async function run(kind, path, describe) {
    setBusy(kind);
    try {
      const out = await api(path, { method: 'POST' });
      setData(out.status);
      toast(describe(out));
      if (kind !== 'likes') onImported?.();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  }

  const repair = () =>
    run('repair', '/admin/instagram/repair', (o) => {
      if (!o.broken) return `All ${o.checked} Instagram photos are fine${o.otherMissing ? ` (${o.otherMissing} uploaded photos have missing files: upload them again)` : ''}`;
      const parts = [`${o.redownloaded} of ${o.broken} broken photos downloaded again`];
      if (o.dropped) parts.push(`${o.dropped} links to unrecoverable photos removed`);
      if (o.unpublished) parts.push(`${o.unpublished} empty ${o.unpublished === 1 ? 'story' : 'stories'} unpublished`);
      if (o.otherMissing) parts.push(`${o.otherMissing} uploaded photos have missing files`);
      return parts.join(' · ');
    });

  const likes = () =>
    run('likes', '/admin/instagram/likes', (o) =>
      !o.posts
        ? 'No imported posts yet'
        : o.likesHidden === o.found && o.found
          ? `Instagram didn't return like counts (likes hidden, or reconnect Instagram with a Business / Creator account)`
          : `Likes updated for ${o.updated} of ${o.posts} posts${o.found < o.posts ? ` (${o.posts - o.found} no longer on Instagram)` : ''}`,
    );

  const fill = () => {
    if (!window.confirm('Replace the photos on the homepage (hero, intro, banner, featured gallery) and the portfolio with random picks from your most-liked Instagram photos?\n\nYour current picks will be replaced.')) return;
    run('fill', '/admin/instagram/fill', fillSummary);
  };

  async function sync() {
    setSyncing(true);
    try {
      const out = await api('/admin/instagram/sync', { method: 'POST' });
      setData(out.status);
      const n = out.created.length;
      if (n) {
        const live = out.created.filter((c) => c.published).length;
        toast(`${n} new ${n === 1 ? 'story' : 'stories'} from Instagram${live === n ? ', now live' : ' saved as drafts'}${out.filled ? '. Homepage & portfolio refreshed' : ''}`);
        onImported?.();
      } else toast('No new Instagram posts');
    } catch (e) {
      toast(e.message, 'error');
      api('/admin/instagram').then(setData).catch(() => {});
    } finally {
      setSyncing(false);
    }
  }

  if (!status) return null;
  return (
    <>
      <Card
        title="Instagram"
        className="mb-6"
        actions={
          status.connected ? (
            <>
              <Button variant="ghost" onClick={() => setOpen(true)}>Settings</Button>
              <Button onClick={sync} disabled={syncing}>{syncing ? 'Checking…' : 'Sync now'}</Button>
            </>
          ) : (
            <Button onClick={() => setOpen(true)}>Connect Instagram</Button>
          )
        }
      >
        {status.connected ? (
          <div className="space-y-1 text-sm text-stone-600">
            <p>
              <Badge tone="green">Connected</Badge>{' '}
              {status.username && <span className="font-medium text-stone-800">@{status.username}</span>}
              {' · '}
              {status.mode === 'hashtag' ? <>New posts tagged <b>{status.hashtag}</b> become</> : 'Every new post becomes'}{' '}
              {status.autoPublish ? 'a live story' : 'a draft story for you to review'}.
            </p>
            <p className="text-stone-500">
              Last checked {ago(status.lastSync)}
              {status.autoSync && ` · checks automatically every ${status.syncEveryMinutes} min`}
              {` · ${status.imported} ${status.imported === 1 ? 'story' : 'stories'} imported`}
            </p>
            {status.lastError && <p className="text-red-600">Last sync failed: {status.lastError}</p>}
            {status.storageWarning && <p className="text-amber-700">{status.storageWarning}</p>}
            {status.autoFill && <p className="text-stone-500">Homepage &amp; portfolio are refreshed after each sync that brings new posts.</p>}
            <div className="flex flex-wrap gap-2 pt-3">
              <Button variant="ghost" onClick={repair} disabled={Boolean(busy)} title="Download photos of imported stories again if their files are missing">
                {busy === 'repair' ? 'Repairing…' : 'Repair images'}
              </Button>
              <Button variant="ghost" onClick={likes} disabled={Boolean(busy)} title="Read the like counts of imported posts again">
                {busy === 'likes' ? 'Reading likes…' : 'Refresh likes'}
              </Button>
              <Button variant="ghost" onClick={fill} disabled={Boolean(busy)} title="Random most-liked Instagram photos, matched to each slot's shape">
                {busy === 'fill' ? 'Filling…' : 'Fill homepage & portfolio from Instagram'}
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-stone-600">
            Connect your Instagram account and new posts show up here as stories automatically, with the caption as the
            story text and every photo of a carousel in the gallery. You can edit them before they go live.
          </p>
        )}
      </Card>
      {open && (
        <InstagramSettings
          status={status}
          onClose={() => setOpen(false)}
          onSaved={(s, connectedNow) => {
            setData(s);
            setOpen(false);
            toast(connectedNow ? `Connected${s.username ? ` to @${s.username}` : ''}` : 'Instagram settings saved');
            if (connectedNow) sync();
          }}
          onDisconnected={(s) => {
            setData(s);
            setOpen(false);
            toast('Instagram disconnected. Imported stories are kept.');
          }}
        />
      )}
    </>
  );
}

function InstagramSettings({ status, onClose, onSaved, onDisconnected }) {
  const toast = useToast();
  const [form, setForm] = useState({
    token: '',
    mode: status.mode,
    hashtag: status.hashtag,
    autoPublish: status.autoPublish,
    category: status.category,
    autoFill: status.autoFill,
    onlyNew: false,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v?.target ? v.target.value : v }));
  const needToken = !status.connected;

  async function save() {
    if (needToken && !form.token.trim()) return toast('Paste the access token first', 'error');
    setBusy(true);
    try {
      const s = await api('/admin/instagram', { method: 'PUT', body: form });
      onSaved(s, Boolean(form.token.trim()));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect Instagram? Stories already imported stay on the site.')) return;
    onDisconnected(await api('/admin/instagram', { method: 'DELETE' }));
  }

  return (
    <Modal
      title={status.connected ? 'Instagram settings' : 'Connect Instagram'}
      onClose={onClose}
      footer={
        <>
          {status.connected && !status.fromEnv && <Button variant="danger" onClick={disconnect} className="mr-auto">Disconnect</Button>}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? 'Checking token…' : needToken ? 'Connect' : 'Save'}</Button>
        </>
      }
    >
      <div className="space-y-5 text-sm">
        {needToken && (
          <ol className="list-decimal space-y-1 rounded-md bg-stone-50 p-4 pl-8 text-stone-600">
            <li>In the Instagram app, switch the account to a <b>Business</b> or <b>Creator</b> account (Settings → Account type).</li>
            <li>At <b>developers.facebook.com</b>, open your app → Use cases → <b>Instagram API</b> → Customize, then “API setup with Unified login” (or “with Instagram login”).</li>
            <li>Generate an access token for your Instagram account (allow access to that account; choose “never expires” if offered).</li>
            <li>Paste the token below. Both kinds work: “EAA…” (Unified / Facebook login) or “IGAA…” (Instagram login).</li>
          </ol>
        )}
        <Field
          label={needToken ? 'Access token *' : 'Replace access token'}
          hint={needToken ? 'Stored on the server only; it is never shown again.' : 'Leave empty to keep the current one.'}
        >
          <textarea className={`${inputCls} font-mono text-xs`} rows={2} value={form.token} onChange={set('token')} placeholder="EAA… or IGAA…" autoComplete="off" spellCheck={false} />
        </Field>
        <Group label="Which posts become stories?">
          <Segmented
            value={form.mode}
            onChange={set('mode')}
            options={[
              ['all', 'Every post'],
              ['hashtag', 'Only posts with a hashtag'],
            ]}
          />
        </Group>
        {form.mode === 'hashtag' && (
          <Field label="Hashtag" hint="Add this hashtag to a caption to send that post to the website.">
            <input className={inputCls} value={form.hashtag} onChange={set('hashtag')} placeholder="#sketchstory" />
          </Field>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Story category">
            <select className={inputCls} value={form.category} onChange={set('category')}>{STORY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Group label="When a post is imported" hint={form.autoPublish ? 'It goes live on the website straight away.' : 'It waits in Stories as a draft until you publish it.'}>
            <Toggle checked={form.autoPublish} onChange={set('autoPublish')} label={form.autoPublish ? 'Publish right away' : 'Save as draft'} />
          </Group>
        </div>
        <Group
          label="Homepage & portfolio"
          hint={form.autoFill ? 'After each sync that brings new posts, the homepage and portfolio get fresh random picks from your most-liked Instagram photos.' : 'Your homepage and portfolio picks only change when you edit them (or use “Fill homepage & portfolio”).'}
        >
          <Toggle checked={form.autoFill} onChange={set('autoFill')} label="Refresh homepage & portfolio after each sync" />
        </Group>
        {needToken && (
          <label className="flex items-start gap-2 text-stone-600">
            <input type="checkbox" className="mt-0.5" checked={form.onlyNew} onChange={(e) => set('onlyNew')(e.target.checked)} />
            <span>Only import posts made from now on (skip the posts already on the account). Otherwise the latest 25 posts are imported.</span>
          </label>
        )}
        <p className="text-xs text-stone-500">
          Captions are read like this: the first line gives the names (“Anna &amp; Rahul | Kochi” also sets the place, as does a line
          starting with 📍), the rest becomes the story text, and hashtags are left out. Reels use their cover image.
        </p>
      </div>
    </Modal>
  );
}

function fillSummary(o) {
  const parts = o.summary.map((x) => `${x.label.replace(/^Home · /, '')}: ${x.added} new${x.note ? ` (${x.note})` : ''}`);
  return `${o.likesKnown ? 'Most-liked' : 'Newest'} Instagram photos placed. ${parts.join(' · ')}`;
}

function Group({ label, hint, children }) {
  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-stone-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
    </div>
  );
}
