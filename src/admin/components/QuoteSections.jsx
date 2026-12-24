/* eslint-disable react-refresh/only-export-components */
import { Button } from '../ui';
import { uid } from './placement';
import { itemCost, itemUnits, priceRate } from '../../shared/quote';

const cell = 'w-full rounded border border-stone-300 px-2 py-1.5 text-sm';
const pick = 'min-w-0 max-w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm';
const grid = 'grid grid-cols-[repeat(3,minmax(0,1fr))_auto_28px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_52px_56px_92px_84px_20px]';

export const newItem = (kind, from = {}) => ({
  id: uid(),
  kind,
  description: from.name || '',
  qty: 1,
  days: 1,
  unit: kind === 'crew' ? from.unit || 'day' : 'item',
  cost: from.cost || 0,
});

// One costing section (pre-production, production, post-production…):
// crew × days, album types and other items, each at its cost to the studio.
export function QuoteSection({ sec, index, count, rates, margin, money, onChange, onRemove, onMove }) {
  const items = sec.items || [];
  const set = (patch) => onChange({ ...sec, ...patch });
  const setItem = (id, patch) => set({ items: items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const add = (item) => set({ items: [...items, item] });
  const cost = items.reduce((t, i) => t + itemCost(i), 0);
  const price = items.reduce((t, i) => t + itemUnits(i) * priceRate(i.cost, margin), 0);
  const crew = rates.crew || [];
  // Crew suggested for this section first.
  const crewSorted = [...crew.filter((c) => c.section === sec.name), ...crew.filter((c) => c.section !== sec.name)];

  return (
    <section className="min-w-0 rounded-lg border border-stone-200 bg-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-4 py-3 sm:px-5">
        <input className="w-full min-w-0 rounded border border-transparent px-1 py-1 text-base font-semibold sm:w-auto sm:flex-1 hover:border-stone-300 focus:border-stone-400" value={sec.name} aria-label="Section name" onChange={(e) => set({ name: e.target.value })} />
        <span className="text-xs text-stone-500">Cost <strong className="tabular-nums text-stone-800">{money(cost)}</strong>{margin > 0 && <> · Client <strong className="tabular-nums text-stone-800">{money(price)}</strong></>}</span>
        <span className="flex gap-1">
          <button className="rounded px-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-30" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move section up">↑</button>
          <button className="rounded px-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-30" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move section down">↓</button>
          <button className="rounded px-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700" onClick={onRemove} aria-label="Remove section">✕</button>
        </span>
      </header>
      <div className="space-y-2 px-4 py-4 sm:px-5">
        {items.length > 0 && (
          <div className={`${grid} hidden text-xs font-medium uppercase text-stone-500 sm:grid`}>
            <span>Item</span><span>No.</span><span>Days</span><span>Cost each</span><span className="text-right">Cost</span><span />
          </div>
        )}
        {items.map((i) => {
          const perUnit = i.kind === 'crew';
          return (
            <div key={i.id} className={`${grid} border-b border-stone-100 pb-3 sm:border-0 sm:pb-0`}>
              <div className="col-span-5 flex min-w-0 items-center gap-2 sm:col-span-1">
                <span title={i.description} className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${i.kind === 'crew' ? 'bg-sky-50 text-sky-800' : i.kind === 'album' ? 'bg-amber-50 text-amber-800' : 'bg-stone-100 text-stone-600'}`}>{i.kind === 'item' ? 'Other' : i.kind}</span>
                <input className={cell} title={i.description} aria-label="Item" placeholder={i.kind === 'crew' ? 'Role, e.g. Candid photographer' : i.kind === 'album' ? 'Album type' : 'Item'} value={i.description} onChange={(e) => setItem(i.id, { description: e.target.value })} />
              </div>
              <label className="text-[11px] text-stone-500 sm:text-sm">
                <span className="sm:hidden">{perUnit ? 'People' : 'Qty'}</span>
                <input className={cell} type="number" min="0" step="any" aria-label={perUnit ? 'Number of people' : 'Quantity'} value={i.qty} onChange={(e) => setItem(i.id, { qty: e.target.value })} />
              </label>
              <label className="text-[11px] text-stone-500 sm:text-sm">
                <span className="capitalize sm:hidden">{perUnit ? `${i.unit || 'day'}s` : ' '}</span>
                {perUnit ? (
                  <input className={cell} type="number" min="0" step="any" aria-label={`Number of ${i.unit || 'day'}s`} title={`${i.unit || 'day'}s`} value={i.days} onChange={(e) => setItem(i.id, { days: e.target.value })} />
                ) : (
                  <span className="block py-1.5 text-center text-stone-300">—</span>
                )}
              </label>
              <label className="text-[11px] text-stone-500 sm:text-sm">
                <span className="sm:hidden">Cost each</span>
                <input className={cell} type="number" min="0" step="any" aria-label={perUnit ? `Cost per ${i.unit || 'day'}` : 'Cost each'} value={i.cost} onChange={(e) => setItem(i.id, { cost: e.target.value })} />
              </label>
              <span className="self-end pb-1.5 text-right text-sm tabular-nums sm:self-center sm:pb-0" title={margin > 0 ? `Client price ${money(itemUnits(i) * priceRate(i.cost, margin))}` : undefined}>{money(itemCost(i))}</span>
              <button className="self-end pb-1.5 text-stone-400 hover:text-red-700 sm:self-center sm:pb-0" onClick={() => set({ items: items.filter((x) => x.id !== i.id) })} aria-label="Remove item">✕</button>
            </div>
          );
        })}
        {!items.length && <p className="text-sm text-stone-500">Nothing in this section yet.</p>}
        <div className="flex flex-wrap gap-2 pt-2">
          <select className={pick} value="" aria-label="Add crew" onChange={(e) => { const c = crew.find((x) => x.id === e.target.value); add(newItem('crew', c)); }}>
            <option value="">+ Crew / service…</option>
            {crewSorted.map((c) => <option key={c.id} value={c.id}>{c.name} ({money(c.cost)}/{c.unit})</option>)}
            <option value="custom">Other role (type it)</option>
          </select>
          <select className={pick} value="" aria-label="Add album" onChange={(e) => { const a = (rates.albums || []).find((x) => x.id === e.target.value); add(newItem('album', a)); }}>
            <option value="">+ Album…</option>
            {(rates.albums || []).map((a) => <option key={a.id} value={a.id}>{a.name} ({money(a.cost)})</option>)}
            <option value="custom">Other album (type it)</option>
          </select>
          <Button variant="secondary" onClick={() => add(newItem('item'))}>+ Other item</Button>
        </div>
      </div>
    </section>
  );
}
