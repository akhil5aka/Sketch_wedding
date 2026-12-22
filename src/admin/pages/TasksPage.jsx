import { useState } from 'react';
import { api, useApi } from '../../lib/api';
import { ERP } from '../../shared/erp';
import { Badge, Button, Field, Modal, PageHeader, inputCls, useToast } from '../ui';
import { BookingSelect, relative, todayStr, useBookingOptions } from '../erp/util';

const prioTone = { high: 'red', normal: 'stone', low: 'blue' };

function TaskModal({ task, onClose, onSave, onDelete }) {
  const [t, setT] = useState(task);
  const set = (k) => (e) => setT({ ...t, [k]: e?.target ? e.target.value : e });
  return (
    <Modal title={task.id ? 'Edit task' : 'New task'} onClose={onClose} footer={<>{task.id && <Button variant="danger" className="mr-auto" onClick={() => onDelete(task)}>Delete</Button>}<Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => onSave(t)}>Save</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Task" className="sm:col-span-2"><input className={inputCls} value={t.title} onChange={set('title')} autoFocus /></Field>
        <Field label="Due date"><input type="date" className={inputCls} value={t.dueDate} onChange={set('dueDate')} /></Field>
        <Field label="Priority"><select className={inputCls} value={t.priority} onChange={set('priority')}><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></Field>
        <Field label="Status"><select className={inputCls} value={t.status} onChange={set('status')}>{ERP.taskStatuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
        <Field label="Assigned to"><input className={inputCls} value={t.assignee} onChange={set('assignee')} /></Field>
        <Field label="Booking" className="sm:col-span-2"><BookingSelect className={inputCls} value={t.bookingId} onChange={set('bookingId')} /></Field>
        <Field label="Notes" className="sm:col-span-2"><textarea className={inputCls} rows={4} value={t.notes} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  );
}

export default function TasksPage() {
  const { data, setData } = useApi('/admin/erp/tasks');
  const bookings = useBookingOptions();
  const toast = useToast();
  const [quick, setQuick] = useState({ title: '', dueDate: '', priority: 'normal' });
  const [editing, setEditing] = useState(null);
  const [dragId, setDragId] = useState(null);
  const bookingName = (id) => bookings.find((b) => b.id === id)?.title;

  async function create(e) {
    e.preventDefault();
    if (!quick.title.trim()) return;
    const t = await api('/admin/erp/tasks', { method: 'POST', body: { ...quick, status: 'todo' } });
    setData((l) => [...l, t]);
    setQuick({ title: '', dueDate: '', priority: 'normal' });
  }
  async function save(t) {
    try {
      const out = t.id ? await api(`/admin/erp/tasks/${t.id}`, { method: 'PUT', body: t }) : await api('/admin/erp/tasks', { method: 'POST', body: t });
      setData((l) => (t.id ? l.map((x) => (x.id === t.id ? out : x)) : [...l, out]));
      setEditing(null);
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  async function remove(t) {
    if (!window.confirm(`Delete “${t.title}”?`)) return;
    await api(`/admin/erp/tasks/${t.id}`, { method: 'DELETE' });
    setData((l) => l.filter((x) => x.id !== t.id));
    setEditing(null);
  }
  async function moveTo(status) {
    const t = data.find((x) => x.id === dragId);
    setDragId(null);
    if (!t || t.status === status) return;
    setData((l) => l.map((x) => (x.id === t.id ? { ...x, status } : x)));
    await api(`/admin/erp/tasks/${t.id}`, { method: 'PUT', body: { ...t, status } });
  }

  const sortTasks = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || ({ high: 0, normal: 1, low: 2 }[a.priority] - { high: 0, normal: 1, low: 2 }[b.priority]);

  return (
    <>
      <PageHeader title="Tasks" subtitle="Your to-do board. Drag cards between columns; click a card to edit it." actions={<Button onClick={() => setEditing({ title: '', notes: '', dueDate: '', priority: 'normal', status: 'todo', bookingId: null, assignee: '' })}>+ New task</Button>} />
      <form onSubmit={create} className="mb-6 flex flex-wrap gap-2 rounded-lg border border-stone-200 bg-white p-3">
        <input className={`${inputCls} min-w-[240px] flex-1`} placeholder="Quick add: e.g. Back up wedding cards" value={quick.title} onChange={(e) => setQuick({ ...quick, title: e.target.value })} />
        <input type="date" className={`${inputCls} w-auto`} value={quick.dueDate} onChange={(e) => setQuick({ ...quick, dueDate: e.target.value })} />
        <select className={`${inputCls} w-auto`} value={quick.priority} onChange={(e) => setQuick({ ...quick, priority: e.target.value })}><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select>
        <Button type="submit">Add</Button>
      </form>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {ERP.taskStatuses.map((col) => {
          const list = (data || []).filter((t) => t.status === col.id).sort(sortTasks);
          return (
            <div key={col.id} onDragOver={(e) => e.preventDefault()} onDrop={() => moveTo(col.id)} className="min-h-[200px] rounded-lg bg-stone-200/50 p-3">
              <h2 className="mb-3 flex justify-between font-sans text-sm font-semibold text-stone-700"><span>{col.label}</span><span className="text-stone-400">{list.length}</span></h2>
              <div className="space-y-2">
                {list.map((t) => {
                  const late = t.status !== 'done' && t.dueDate && t.dueDate < todayStr();
                  return (
                    <div key={t.id} draggable onDragStart={() => setDragId(t.id)} onClick={() => setEditing(t)} className={`cursor-pointer rounded-md border bg-white p-3 shadow-sm hover:border-stone-400 ${late ? 'border-red-300' : 'border-stone-200'} ${dragId === t.id ? 'opacity-40' : ''}`}>
                      <p className={`text-sm font-medium ${t.status === 'done' ? 'text-stone-400 line-through' : ''}`}>{t.title}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                        {t.priority !== 'normal' && <Badge tone={prioTone[t.priority]}>{t.priority}</Badge>}
                        {t.dueDate && <span className={late ? 'font-medium text-red-700' : ''}>{relative(t.dueDate)}</span>}
                        {t.bookingId && <span className="truncate">· {bookingName(t.bookingId)}</span>}
                        {t.assignee && <span>· {t.assignee}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {editing && <TaskModal task={editing} onClose={() => setEditing(null)} onSave={save} onDelete={remove} />}
    </>
  );
}
