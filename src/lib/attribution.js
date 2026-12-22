// Remembers how a visitor first arrived (campaign tags, the site that linked
// here, the first page), for the enquiry form's "where did this lead come
// from" report. Kept for the browser session only.
const KEY = 'sw_attribution';

export function captureAttribution() {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const q = new URLSearchParams(window.location.search);
    let referrer = '';
    if (document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (host && host !== window.location.hostname.replace(/^www\./, '')) referrer = host;
    }
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        utm: { source: q.get('utm_source') || q.get('ref') || '', medium: q.get('utm_medium') || '', campaign: q.get('utm_campaign') || '' },
        referrer,
        landing: window.location.pathname,
      }),
    );
  } catch {
    /* private mode etc. */
  }
}

export function attribution() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}
