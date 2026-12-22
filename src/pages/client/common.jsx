/* eslint-disable react-refresh/only-export-components */
import { useEffect } from 'react';

export const fmtMoney = (currency = 'INR') => (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n || 0);
export const fmtDate = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => (d ? new Date((d.length === 10 ? d + 'T00:00:00' : d)).toLocaleDateString('en-IN', opts) : '');

// Client pages are private: keep them out of search engines and set a title.
export function usePrivatePage(title) {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    if (title) document.title = title;
    return () => meta.remove();
  }, [title]);
}

export function Panel({ title, eyebrow, children, id, className = '' }) {
  return (
    <section id={id} className={`bg-white p-6 shadow-[0_1px_0_rgba(0,0,0,0.05)] md:p-10 ${className}`}>
      {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
      {title && <h2 className="mb-6 font-display text-3xl">{title}</h2>}
      {children}
    </section>
  );
}

export function ContactStudio({ business: b, text = 'Questions? Talk to us' }) {
  const wa = b?.whatsapp && `https://wa.me/${b.whatsapp.replace(/\D/g, '')}`;
  return (
    <p className="text-center text-sm text-ink/60">
      {text}:{' '}
      {wa && <a className="text-gold-dark underline" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
      {wa && (b.phone || b.email) && ' · '}
      {b?.phone && <a className="text-gold-dark underline" href={`tel:${b.phone.replace(/\s/g, '')}`}>{b.phone}</a>}
      {b?.phone && b?.email && ' · '}
      {b?.email && <a className="text-gold-dark underline" href={`mailto:${b.email}`}>{b.email}</a>}
    </p>
  );
}
