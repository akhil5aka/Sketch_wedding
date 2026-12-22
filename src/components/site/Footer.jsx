import { Link } from 'react-router-dom';
import { useSite } from './SiteContext';

export default function Footer() {
  const { settings: s, hasPackages, hasReviews, locations } = useSite();
  const socials = [
    ['Instagram', s.instagram],
    ['Facebook', s.facebook],
    ['YouTube', s.youtube],
    ['WhatsApp', s.whatsapp && `https://wa.me/${s.whatsapp.replace(/\D/g, '')}`],
  ].filter(([, url]) => url);

  return (
    <footer className="bg-ink px-6 pb-10 pt-20 text-ivory/80">
      <div className="mx-auto grid max-w-7xl gap-12 md:grid-cols-3">
        <div>
          <p className="font-display text-2xl uppercase tracking-[0.3em] text-ivory">{s.siteName || 'Sketch Wedding'}</p>
          <p className="mt-5 max-w-xs font-light leading-7">{s.quote}</p>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-3 text-[11px] uppercase tracking-[0.25em] md:justify-center">
          {[['/stories', 'Stories'], ['/portfolio', 'Portfolio'], ['/films', 'Films'], hasPackages && ['/packages', 'Packages'], hasReviews && ['/reviews', 'Reviews'], ['/blog', 'Blog'], ['/about', 'About'], ['/contact', 'Contact']].filter(Boolean).map(([to, l]) => (
            <Link key={to} to={to} className="hover:text-gold-light">{l}</Link>
          ))}
        </div>
        <div className="space-y-2 font-light md:text-right">
          <p className="eyebrow mb-4 !text-gold-light">Get in touch</p>
          {s.phone && <p><a href={`tel:${s.phone.replace(/\s/g, '')}`} className="hover:text-gold-light">{s.phone}</a></p>}
          {s.email && <p><a href={`mailto:${s.email}`} className="hover:text-gold-light">{s.email}</a></p>}
          {s.location && <p>{s.location}</p>}
          {socials.length > 0 && (
            <p className="flex gap-5 pt-3 text-[11px] uppercase tracking-[0.2em] md:justify-end">
              {socials.map(([label, url]) => (
                <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="hover:text-gold-light">{label}</a>
              ))}
            </p>
          )}
        </div>
      </div>
      {locations.length > 0 && (
        <nav className="mx-auto mt-14 max-w-7xl text-center text-xs">
          <p className="eyebrow mb-3 !text-gold-light">Wedding photographer in</p>
          <p className="flex flex-wrap justify-center gap-x-5 gap-y-2 uppercase tracking-[0.2em] text-ivory/60">
            {locations.map((l) => <Link key={l.slug} to={`/wedding-photographer/${l.slug}`} className="hover:text-gold-light">{l.name}</Link>)}
          </p>
        </nav>
      )}
      <p className="mx-auto mt-16 max-w-7xl border-t border-ivory/10 pt-8 text-center text-xs tracking-widest text-ivory/40">
        © {new Date().getFullYear()} {s.siteName || 'Sketch Wedding'}. All rights reserved.
      </p>
    </footer>
  );
}
