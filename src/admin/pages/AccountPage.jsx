import { useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Field, PageHeader, inputCls, useToast } from '../ui';
import { useMe } from '../erp/util';

export default function AccountPage() {
  const me = useMe();
  const [f, setF] = useState({ current: '', password: '', again: '' });
  const toast = useToast();
  async function save(e) {
    e.preventDefault();
    if (f.password !== f.again) return toast("The new passwords don't match", 'error');
    try {
      await api('/admin/account/password', { method: 'POST', body: f });
      setF({ current: '', password: '', again: '' });
      toast('Password changed');
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  return (
    <>
      <PageHeader title="My account" subtitle={`Signed in as ${me.name} (@${me.user}).`} />
      <Card title="Change password" className="max-w-md">
        <form onSubmit={save} className="space-y-3">
          <Field label="Current password"><input type="password" className={inputCls} value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" required /></Field>
          <Field label="New password" hint="At least 8 characters."><input type="password" className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" minLength={8} required /></Field>
          <Field label="New password again"><input type="password" className={inputCls} value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} autoComplete="new-password" required /></Field>
          <Button type="submit">Change password</Button>
        </form>
      </Card>
    </>
  );
}
