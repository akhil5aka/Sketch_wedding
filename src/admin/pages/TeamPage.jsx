import { useState } from 'react';
import { api, useApi } from '../../lib/api';
import { Badge, Button, Card, Field, PageHeader, inputCls, useToast } from '../ui';

const ROLE_INFO = {
  manager: ['Manager', 'Everything except Finance, payments, Team and Backup.'],
  team: ['Team (editor / shooter)', 'Only “My work”: the shoots, tasks and deliverables assigned to their name.'],
};
const BLANK = { name: '', username: '', phone: '', role: 'team', password: '' };

export default function TeamPage() {
  const { data, setData, reload } = useApi('/admin/team');
  const [f, setF] = useState(BLANK);
  const [reset, setReset] = useState({});
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function add(e) {
    e.preventDefault();
    try {
      await api('/admin/team', { method: 'POST', body: f });
      toast(`Account created for ${f.name || f.username}`);
      setF(BLANK);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  async function update(u, patch, msg = 'Saved') {
    try {
      const out = await api(`/admin/team/${u.id}`, { method: 'PUT', body: patch });
      setData((d) => ({ ...d, users: d.users.map((x) => (x.id === u.id ? out : x)) }));
      toast(msg);
      return true;
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  async function remove(u) {
    if (!window.confirm(`Delete ${u.name}'s account? They are signed out straight away.`)) return;
    await api(`/admin/team/${u.id}`, { method: 'DELETE' });
    reload();
  }

  return (
    <>
      <PageHeader title="Team" subtitle={`Give editors and second shooters their own login. Assign work to them by typing their name (e.g. “${data?.users[0]?.name || 'Ravi'}”) in a deliverable's “Assigned to”, a task's assignee or a shoot's crew. You sign in as “${data?.owner || 'admin'}” with full access.`} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="People">
          {!data?.users.length && <p className="py-6 text-center text-sm text-stone-500">Nobody else yet.</p>}
          <ul className="divide-y divide-stone-100">
            {data?.users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{u.name} <span className="font-normal text-stone-500">@{u.username}</span> {!u.active && <Badge tone="red">Disabled</Badge>}</p>
                  <p className="text-xs text-stone-500">{u.phone || 'No phone (add one to WhatsApp them shoot reminders)'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select className="rounded border border-stone-300 px-2 py-1.5 text-sm" value={u.role} onChange={(e) => update(u, { role: e.target.value }, 'Role changed')}>
                    {Object.entries(ROLE_INFO).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <input className="w-36 rounded border border-stone-300 px-2 py-1.5 text-sm" placeholder="New password" value={reset[u.id] || ''} onChange={(e) => setReset({ ...reset, [u.id]: e.target.value })} />
                  <Button variant="secondary" disabled={(reset[u.id] || '').length < 8} onClick={async () => (await update(u, { password: reset[u.id] }, 'Password changed')) && setReset({ ...reset, [u.id]: '' })}>Set</Button>
                  <Button variant="ghost" onClick={() => update(u, { active: !u.active }, u.active ? 'Disabled' : 'Enabled')}>{u.active ? 'Disable' : 'Enable'}</Button>
                  <Button variant="ghost" className="text-red-700" onClick={() => remove(u)}>Delete</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Add a person">
          <form onSubmit={add} className="space-y-3">
            <Field label="Name (as you write it in assignments)"><input className={inputCls} value={f.name} onChange={set('name')} required placeholder="Ravi" /></Field>
            <Field label="Username"><input className={inputCls} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') })} required placeholder="ravi" /></Field>
            <Field label="Phone / WhatsApp"><input className={inputCls} value={f.phone} onChange={set('phone')} /></Field>
            <Field label="Access" hint={ROLE_INFO[f.role][1]}>
              <select className={inputCls} value={f.role} onChange={set('role')}>{Object.entries(ROLE_INFO).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
            </Field>
            <Field label="Password" hint="At least 8 characters. They can change it under My account."><input className={inputCls} value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></Field>
            <Button type="submit" className="w-full">Create account</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
