// Input sanitisers shared by the API modules.
export const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const text = (v, max = 50000) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').slice(0, max) : '');
export const bool = (v) => v === true || v === 'true';
export const num = (v, min, max, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
export const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
export const dateStr = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
export const timeStr = (v) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : '');
export const money = (v) => Math.round(num(v, 0, 1e11, 0) * 100) / 100;
