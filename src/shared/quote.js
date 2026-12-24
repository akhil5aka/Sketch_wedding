// Quotation pricing, shared by the server (totals, PDF, client page) and the
// admin editor so every place computes the same numbers.
//
// A quotation is built from sections (pre-production, production,
// post-production…). Each section holds cost items: crew (number of people ×
// days × cost per day), album types, or anything else. The profit margin is
// added on top of cost, giving the client price of every item. Discount and
// GST then apply to the client price.

export const QUOTE_TIERS = [
  { id: 'basic', label: 'Base' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'premium', label: 'Premium' },
];
export const tierLabel = (id) => QUOTE_TIERS.find((t) => t.id === id)?.label || '';

export const ITEM_KINDS = ['crew', 'album', 'item'];
export const UNITS = ['day', 'event', 'hour', 'project', 'item'];

// What the client sees on the quotation page and PDF.
export const CLIENT_VIEWS = [
  { id: 'items', label: 'Every item with its price' },
  { id: 'sections', label: 'Items listed, a price per section' },
  { id: 'total', label: 'Items listed, total price only' },
];

export const DEFAULT_SECTIONS = ['Pre-production', 'Production (shoot days)', 'Post-production'];

export const DEFAULT_RATE_CARD = {
  crew: [
    { id: 'candid', name: 'Candid photographer', unit: 'day', cost: 15000, section: 'Production (shoot days)' },
    { id: 'traditional', name: 'Traditional photographer', unit: 'day', cost: 8000, section: 'Production (shoot days)' },
    { id: 'cinema', name: 'Cinematographer', unit: 'day', cost: 15000, section: 'Production (shoot days)' },
    { id: 'video', name: 'Traditional videographer', unit: 'day', cost: 8000, section: 'Production (shoot days)' },
    { id: 'drone', name: 'Drone operator', unit: 'day', cost: 10000, section: 'Production (shoot days)' },
    { id: 'assistant', name: 'Assistant / lighting', unit: 'day', cost: 3000, section: 'Production (shoot days)' },
    { id: 'planning', name: 'Planning & recce visit', unit: 'event', cost: 3000, section: 'Pre-production' },
    { id: 'prewed', name: 'Pre-wedding shoot crew', unit: 'day', cost: 12000, section: 'Pre-production' },
    { id: 'photoedit', name: 'Photo editor (colour & retouch)', unit: 'day', cost: 2500, section: 'Post-production' },
    { id: 'videoedit', name: 'Video editor (highlight & full film)', unit: 'day', cost: 3500, section: 'Post-production' },
    { id: 'albumdesign', name: 'Album designer', unit: 'project', cost: 4000, section: 'Post-production' },
    { id: 'travel', name: 'Travel & stay', unit: 'day', cost: 3000, section: 'Production (shoot days)' },
  ],
  albums: [
    { id: 'standard', name: 'Standard album (30 sheets, 12×36)', cost: 12000 },
    { id: 'premium', name: 'Premium album (40 sheets, 12×36, leather)', cost: 20000 },
    { id: 'luxury', name: 'Luxury album (50 sheets, Italian cover, box)', cost: 35000 },
    { id: 'mini', name: 'Parents’ mini album (20 sheets)', cost: 5000 },
  ],
};

const n = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const r2 = (v) => Math.round(v * 100) / 100;

// Old quotations had a flat item list; show them as one section.
export function sectionsOf(q) {
  if (Array.isArray(q.sections) && q.sections.length) return q.sections;
  return [{ id: 'services', name: 'Services', items: (q.items || []).map((i) => ({ ...i, kind: 'item', days: 1, unit: 'item', cost: i.cost ?? i.rate })) }];
}

// Cost-side numbers of one item.
export const itemUnits = (i) => Math.max(0, n(i.qty, 1)) * (i.kind === 'album' || i.kind === 'item' ? 1 : Math.max(0, n(i.days, 1)));
export const itemCost = (i) => itemUnits(i) * Math.max(0, n(i.cost));
// Price per unit for the client: cost plus margin (whole rupees once a margin applies).
export const priceRate = (cost, margin) => (n(margin) ? Math.round(n(cost) * (1 + n(margin) / 100)) : r2(n(cost)));

function detailOf(i) {
  if (i.kind !== 'crew') return '';
  const qty = n(i.qty, 1);
  const days = n(i.days, 1);
  const unit = `${days} ${i.unit || 'day'}${days === 1 ? '' : 's'}`;
  if (qty !== 1 && days !== 1) return `${qty} × ${unit}`;
  if (qty !== 1) return `× ${qty}`;
  return days !== 1 ? unit : '';
}

// The client lines, grouped by section, at client prices.
export function clientSections(q) {
  return sectionsOf(q)
    .map((s) => {
      const lines = (s.items || [])
        .filter((i) => i.description || n(i.cost))
        .map((i) => {
          const detail = detailOf(i);
          const qty = itemUnits(i);
          const rate = priceRate(i.cost, q.margin);
          return { id: i.id, section: s.name, description: detail ? `${i.description} (${detail})` : i.description, qty, rate, amount: r2(qty * rate) };
        });
      return { id: s.id, name: s.name, lines, amount: r2(lines.reduce((t, l) => t + l.amount, 0)) };
    })
    .filter((s) => s.lines.length);
}

// Flat client lines ({description, qty, rate}) for invoices, matching the
// level of detail the client sees.
export function clientLines(q) {
  const secs = clientSections(q);
  const view = q.clientView || 'items';
  if (view === 'total') return [{ description: q.title || 'Wedding photography & films', qty: 1, rate: r2(secs.reduce((t, s) => t + s.amount, 0)) }];
  if (view === 'sections') return secs.map((s) => ({ description: `${s.name}: ${s.lines.map((l) => l.description).join(', ')}`, qty: 1, rate: s.amount }));
  return secs.flatMap((s) => s.lines.map(({ description, qty, rate }) => ({ description, qty, rate })));
}

export function quoteTotals(q) {
  const secs = clientSections(q);
  const cost = r2(sectionsOf(q).reduce((t, s) => t + (s.items || []).reduce((u, i) => u + itemCost(i), 0), 0));
  const subtotal = r2(secs.reduce((t, s) => t + s.amount, 0));
  const discount = Math.min(Math.max(0, n(q.discount)), subtotal);
  const taxable = r2(subtotal - discount);
  const tax = Math.round(taxable * n(q.taxRate)) / 100;
  const profit = r2(taxable - cost);
  return { cost, markup: r2(subtotal - cost), subtotal, discount, taxable, tax, total: r2(taxable + tax), profit, profitPct: taxable > 0 ? Math.round((profit / taxable) * 1000) / 10 : 0 };
}

// Everything the client may see: no costs or margin, and prices only at the
// level of detail chosen in "What the client sees".
export function clientQuote(q) {
  const view = q.clientView || 'items';
  const t = quoteTotals(q);
  return {
    view,
    sections: clientSections(q).map((s) => ({
      name: s.name,
      amount: view === 'sections' ? s.amount : null,
      lines: s.lines.map((l) => (view === 'items' ? { description: l.description, qty: l.qty, rate: l.rate, amount: l.amount } : { description: l.description })),
    })),
    totals: { subtotal: t.subtotal, discount: t.discount, taxable: t.taxable, tax: t.tax, total: t.total },
  };
}
