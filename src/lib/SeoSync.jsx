import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

// The server already puts the right <head> in the first HTML response (what
// search engines read). This keeps the tab title and share tags correct as
// visitors move between pages inside the app.
function setMeta(attr, key, value) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!value) return el?.remove();
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

export default function SeoSync() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith('/studio')) return;
    let alive = true;
    fetch(`/__seo?path=${encodeURIComponent(pathname)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((seo) => {
        if (!alive || !seo) return;
        const doc = new DOMParser().parseFromString(`<head>${seo.head}</head>`, 'text/html');
        const get = (sel) => doc.head.querySelector(sel)?.getAttribute('content');
        document.title = doc.title;
        setMeta('name', 'description', get('meta[name="description"]'));
        for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) setMeta('property', p, get(`meta[property="${p}"]`));
        const canonical = doc.head.querySelector('link[rel=canonical]')?.getAttribute('href');
        let link = document.head.querySelector('link[rel=canonical]');
        if (canonical) {
          if (!link) {
            link = document.createElement('link');
            link.rel = 'canonical';
            document.head.appendChild(link);
          }
          link.href = canonical;
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);
  return null;
}
