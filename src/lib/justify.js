// Ratio-aware layout: packs photos into rows like an editorial album.
// Items with size "auto" are grouped so each row fills the container width at
// roughly `targetHeight`; portraits naturally end up 3-4 per row, landscapes
// 2 per row, panoramas alone. Any other size gives the photo its own row.

export function buildRows(items, width, { targetHeight = 380, gap = 12 } = {}) {
  const rows = [];
  let cur = [];
  let sum = 0;
  const flush = (complete) => {
    if (!cur.length) return;
    rows.push({ type: 'row', items: cur, ratioSum: sum, complete });
    cur = [];
    sum = 0;
  };
  for (const it of items) {
    const ratio = it.photo?.ratio || 1;
    if (it.size && it.size !== 'auto') {
      flush(false);
      rows.push({ type: 'single', item: it });
      continue;
    }
    cur.push(it);
    sum += ratio;
    if (sum * targetHeight + gap * (cur.length - 1) >= width) flush(true);
  }
  flush(false);

  // An unfinished row is only stretched if it is already mostly full;
  // otherwise it keeps its natural height and is centered.
  for (const r of rows) {
    if (r.type === 'row' && !r.complete) {
      const natural = r.ratioSum * targetHeight + gap * (r.items.length - 1);
      r.widthPct = natural >= width * 0.7 ? 100 : Math.max(20, (natural / width) * 100);
    } else if (r.type === 'row') r.widthPct = 100;
  }
  return rows;
}

export function targetHeightFor(width) {
  if (width < 480) return 200;
  if (width < 768) return 260;
  if (width < 1200) return 340;
  return 400;
}

// "Auto-arrange" in the admin: reorder so shapes sit together nicely.
// Panoramas get a full row, landscapes come in pairs, portraits in threes.
export function autoArrange(items) {
  const pano = [], land = [], port = [];
  for (const it of items) {
    const o = it.photo?.orientation;
    if (o === 'panorama') pano.push({ ...it, size: 'full' });
    else if (o === 'landscape') land.push({ ...it, size: 'auto' });
    else port.push({ ...it, size: 'auto' });
  }
  const out = [];
  let turn = 0;
  while (pano.length || land.length || port.length) {
    if (turn % 3 === 0 && land.length) out.push(...land.splice(0, Math.min(2, land.length)));
    else if (turn % 3 === 1 && port.length) out.push(...port.splice(0, Math.min(3, port.length)));
    else if (turn % 3 === 2 && pano.length) out.push(pano.shift());
    else if (!land.length && !port.length && pano.length) out.push(pano.shift());
    turn++;
  }
  return out;
}
