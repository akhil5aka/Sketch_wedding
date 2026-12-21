// Pure HTML helpers, shared by the Express server (production) and the Vite
// dev plugin, so both serve the same SEO tags.

export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// JSON-LD must not be able to close its <script> tag.
export const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

// Replaces the <!--seo:start-->…<!--seo:end--> block in index.html and puts a
// crawler-readable snapshot inside #root (React replaces it when it starts).
export function applySeo(html, { head, body }) {
  let out = html.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, `<!--seo:start-->\n${head}\n    <!--seo:end-->`);
  if (body) out = out.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  return out;
}
