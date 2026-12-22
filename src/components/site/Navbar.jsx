import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useSite } from './SiteContext';

const BASE_LINKS = [
  ['/', 'Home'],
  ['/stories', 'Stories'],
  ['/portfolio', 'Portfolio'],
  ['/films', 'Films'],
  ['/packages', 'Packages'],
  ['/blog', 'Blog'],
  ['/about', 'About'],
  ['/contact', 'Contact'],
];

// Pages that open with a full-bleed image get a transparent header.
const overlayPage = (path) => path === '/' || path === '/films' || path.startsWith('/story/');

export default function Navbar() {
  const { settings, hasPackages } = useSite();
  const LINKS = BASE_LINKS.filter(([to]) => to !== '/packages' || hasPackages);
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const transparent = overlayPage(pathname) && !scrolled && !open;
  const name = settings.siteName || 'Sketch Wedding';

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
        transparent ? 'bg-transparent text-white' : 'bg-ivory/95 text-ink shadow-[0_1px_0_rgba(0,0,0,0.06)] backdrop-blur'
      }`}
    >
      <div className={`mx-auto flex max-w-7xl items-center justify-between px-6 transition-all duration-500 ${transparent ? 'py-7' : 'py-4'}`}>
        <Link to="/" className="font-display text-xl uppercase tracking-[0.3em] md:text-2xl">{name}</Link>
        <nav className="hidden lg:block">
          <ul className="flex gap-8 text-[11px] uppercase tracking-[0.25em]">
            {LINKS.map(([to, label]) => (
              <li key={to}>
                <NavLink to={to} end={to === '/'} className={({ isActive }) => `pb-1 transition-colors hover:text-gold ${isActive ? 'border-b border-gold' : ''}`}>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <button className="lg:hidden" onClick={() => setOpen(!open)} aria-label="Toggle menu" aria-expanded={open}>
          <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            {open ? <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" /> : <path strokeLinecap="round" d="M4 7h16M4 12h16M10 17h10" />}
          </svg>
        </button>
      </div>
      {open && (
        <nav className="fixed inset-0 top-[60px] flex flex-col items-center justify-center bg-ivory text-ink lg:hidden">
          <ul className="space-y-6 text-center font-display text-3xl uppercase tracking-[0.15em]">
            {LINKS.map(([to, label]) => (
              <li key={to}><Link to={to} className="hover:text-gold">{label}</Link></li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
