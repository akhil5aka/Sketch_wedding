export function formatDate(value, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!value) return '';
  const d = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', opts);
}

// Split text into blocks: blank lines separate paragraphs, lines starting with
// "## " become sub-headings. Rendered as React text, never as HTML.
export function textBlocks(text) {
  const out = [];
  for (const chunk of String(text || '').split(/\n{2,}/)) {
    const lines = chunk.split('\n');
    let para = [];
    for (const line of lines) {
      if (line.startsWith('## ')) {
        if (para.length) out.push({ type: 'p', text: para.join('\n') });
        para = [];
        out.push({ type: 'h', text: line.slice(3).trim() });
      } else if (line.trim()) para.push(line);
    }
    if (para.length) out.push({ type: 'p', text: para.join('\n') });
  }
  return out;
}

export const focusStyle = (pl) => ({
  objectFit: pl?.fit || 'cover',
  objectPosition: `${pl?.focusX ?? 50}% ${pl?.focusY ?? 50}%`,
});
