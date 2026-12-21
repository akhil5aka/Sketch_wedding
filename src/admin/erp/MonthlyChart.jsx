import { useState } from 'react';
import useElementWidth from '../../components/site/useElementWidth';

// Grouped monthly bars: income vs expenses. Default palette slots 1 & 2
// (validated categorical pair), one y-axis, rounded data-ends on the baseline,
// legend + hover tooltip, and a table view for exact numbers.
const SERIES = [
  { key: 'income', label: 'Income', color: '#257de0' },
  { key: 'expense', label: 'Expenses', color: '#f47230' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function niceMax(v) {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}

// Bar with a 4px rounded top and a square base on the baseline.
function bar(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export default function MonthlyChart({ months, money, compact }) {
  const [ref, width] = useElementWidth();
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const H = 240, top = 12, bottom = 24, left = 56;
  const plotW = Math.max(0, width - left - 8);
  const plotH = H - top - bottom;
  const max = niceMax(Math.max(...months.flatMap((m) => [m.income, m.expense])));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const slot = plotW / 12;
  const bw = Math.max(3, Math.min(18, (slot - 10) / 2));
  const y = (v) => top + plotH - (v / max) * plotH;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-xs text-stone-600" role="list" aria-label="Legend">
          {SERIES.map((s) => <span key={s.key} role="listitem" className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}
        </div>
        <button className="text-xs text-stone-600 hover:underline" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show as table'}</button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-1">Month</th><th className="py-1 text-right">Income</th><th className="py-1 text-right">Expenses</th><th className="py-1 text-right">Profit</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {months.map((m, i) => <tr key={i}><td className="py-1.5">{MONTHS[i]}</td><td className="py-1.5 text-right tabular-nums">{money(m.income)}</td><td className="py-1.5 text-right tabular-nums">{money(m.expense)}</td><td className="py-1.5 text-right tabular-nums">{money(m.income - m.expense)}</td></tr>)}
          </tbody>
        </table>
      ) : (
        <div ref={ref} className="relative">
          {width > 0 && (
            <svg width={width} height={H} role="img" aria-label="Monthly income and expenses">
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={left} x2={width - 8} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#a8a29e' : '#e7e5e4'} strokeWidth="1" />
                  <text x={left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#78716c">{compact(t)}</text>
                </g>
              ))}
              {months.map((m, i) => {
                const cx = left + slot * i + slot / 2;
                return (
                  <g key={i}>
                    {SERIES.map((s, j) => {
                      const v = m[s.key];
                      const h = (v / max) * plotH;
                      const x = j === 0 ? cx - bw - 1 : cx + 1; // 2px gap between the pair
                      return v > 0 ? <path key={s.key} d={bar(x, y(v), bw, h)} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.35} /> : null;
                    })}
                    <text x={cx} y={H - 6} textAnchor="middle" fontSize="11" fill="#78716c">{MONTHS[i]}</text>
                    <rect x={cx - slot / 2} y={top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
                  </g>
                );
              })}
            </svg>
          )}
          {hover !== null && (
            <div className="pointer-events-none absolute top-0 z-10 w-44 rounded-md border border-stone-200 bg-white p-2.5 text-xs shadow-lg" style={{ left: Math.min(Math.max(0, left + slot * hover + slot / 2 - 88), width - 176) }}>
              <p className="mb-1 font-semibold">{MONTHS[hover]}</p>
              {SERIES.map((s) => <p key={s.key} className="flex justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label}</span><span className="tabular-nums">{money(months[hover][s.key])}</span></p>)}
              <p className="mt-1 flex justify-between border-t border-stone-100 pt-1"><span>Profit</span><span className="tabular-nums">{money(months[hover].income - months[hover].expense)}</span></p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
