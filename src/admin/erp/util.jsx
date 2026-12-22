/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Badge } from '../ui';
import { ERP } from '../../shared/erp';

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (date, n) => {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const shortDate = (v) => (v ? new Date(v + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// "in 3 days" / "2 days overdue" / "today"
export function relative(date) {
  if (!date) return '';
  const diff = Math.round((new Date(date + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  return diff > 0 ? `in ${diff} days` : `${-diff} days overdue`;
}

let settingsCache = null;
// Called after Settings are saved so quotations pick up the new logo/details.
export const setBusinessCache = (s) => { settingsCache = s; };
export function useBusiness() {
  const [s, setS] = useState(settingsCache);
  useEffect(() => {
    if (!settingsCache) api('/admin/settings').then((x) => { settingsCache = x; setS(x); }).catch(() => {});
  }, []);
  return s || {};
}

export function useMoney() {
  const { currency } = useBusiness();
  return (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n || 0);
}

const toneMap = { stone: 'stone', green: 'green', amber: 'amber', blue: 'blue', red: 'red' };
export function StatusBadge({ list, value }) {
  const s = ERP[list].find((x) => x.id === value);
  return <Badge tone={toneMap[s?.tone] || 'stone'}>{s?.label || value}</Badge>;
}

// Bookings for <select>s, cached for the session.
let bookingsCache = null;
export function useBookingOptions() {
  const [list, setList] = useState(bookingsCache || []);
  useEffect(() => {
    api('/admin/erp/bookings').then((b) => {
      bookingsCache = b.sort((x, y) => (y.firstDate || '').localeCompare(x.firstDate || ''));
      setList(bookingsCache);
    });
  }, []);
  return list;
}

export function BookingSelect({ value, onChange, className = '' }) {
  const list = useBookingOptions();
  return (
    <select className={className} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">No booking</option>
      {list.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.title}</option>)}
    </select>
  );
}

export function Stat({ label, value, sub, tone }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === 'red' ? 'text-red-700' : tone === 'green' ? 'text-emerald-700' : ''}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-stone-500">{sub}</p>}
    </div>
  );
}
