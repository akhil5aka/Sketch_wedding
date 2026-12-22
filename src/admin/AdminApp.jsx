import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { AdminDataProvider } from './AdminData';
import { Button, ToastProvider, inputCls } from './ui';
import Dashboard from './pages/Dashboard';
import MediaPage from './pages/MediaPage';
import SectionsPage from './pages/SectionsPage';
import StoriesAdmin from './pages/StoriesAdmin';
import StoryEditor from './pages/StoryEditor';
import PostsAdmin from './pages/PostsAdmin';
import PostEditor from './pages/PostEditor';
import EnquiriesPage from './pages/EnquiriesPage';
import SettingsPage from './pages/SettingsPage';
import VideosPage from './pages/VideosPage';
import CalendarPage from './pages/CalendarPage';
import BookingsPage from './pages/BookingsPage';
import BookingEditor from './pages/BookingEditor';
import DeliveriesPage from './pages/DeliveriesPage';
import TasksPage from './pages/TasksPage';
import QuotesPage from './pages/QuotesPage';
import QuoteEditor from './pages/QuoteEditor';
import QuotePrint from './pages/QuotePrint';
import FinancePage from './pages/FinancePage';
import { useBusiness } from './erp/util';

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const title = document.title;
    document.title = 'Studio · Admin';
    return () => {
      meta.remove();
      document.title = title;
    };
  }, []);
}

function Login({ onLogin }) {
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: form });
      onLogin(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4 font-sans">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-lg border border-stone-200 bg-white p-8 shadow-sm">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-stone-400">Studio</p>
          <h1 className="mt-1 font-sans text-xl font-semibold">Sign in to manage the site</h1>
        </div>
        <input className={inputCls} placeholder="Username" autoComplete="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoFocus />
        <input className={inputCls} type="password" placeholder="Password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        {error && <p className="text-sm text-red-700">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
    </div>
  );
}

const NAV = [
  ['', 'Dashboard'],
  { heading: 'Studio' },
  ['calendar', 'Calendar'],
  ['bookings', 'Bookings'],
  ['deliveries', 'Deliveries'],
  ['tasks', 'Tasks'],
  ['quotes', 'Quotations'],
  ['finance', 'Finance'],
  ['enquiries', 'Enquiries'],
  { heading: 'Website' },
  ['sections', 'Site photos & layout'],
  ['media', 'Media library'],
  ['videos', 'Videos (YouTube)'],
  ['stories', 'Stories'],
  ['posts', 'Blog'],
  ['settings', 'Site text, contact & SEO'],
];

export default function AdminApp({ basePath }) {
  useNoIndex();
  const [user, setUser] = useState(undefined);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    api('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null));
  }, []);

  if (user === undefined) return null;
  if (!user) return <Login onLogin={setUser} />;

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  };

  if (/\/print\/quote\//.test(window.location.pathname)) {
    return (
      <Routes>
        <Route path="print/quote/:id" element={<QuotePrint />} />
      </Routes>
    );
  }

  return (
    <ToastProvider>
      <AdminDataProvider>
        <div className="min-h-screen bg-stone-100 font-sans text-stone-900 lg:flex">
          <aside className={`${menu ? 'block' : 'hidden'} border-r border-stone-200 bg-white lg:sticky lg:top-0 lg:block lg:h-screen lg:w-60 lg:shrink-0 lg:overflow-y-auto`}>
            <div className="hidden px-5 py-5 lg:block">
              <p className="text-xs font-medium uppercase tracking-widest text-stone-400">Studio</p>
              <SidebarBrand />
            </div>
            <nav className="space-y-0.5 px-3 py-2">
              {NAV.map((item) => {
                if (item.heading) return <p key={item.heading} className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-widest text-stone-400">{item.heading}</p>;
                const [to, label] = item;
                return (
                <NavLink
                  key={to}
                  to={`${basePath}/${to}`}
                  end={to === ''}
                  onClick={() => setMenu(false)}
                  className={({ isActive }) => `block rounded-md px-3 py-2 text-sm ${isActive ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
                >
                  {label}
                </NavLink>
                );
              })}
            </nav>
            <div className="space-y-1 border-t border-stone-100 px-3 py-3 text-sm">
              <Link to="/" target="_blank" className="block rounded-md px-3 py-2 text-stone-600 hover:bg-stone-100">View site ↗</Link>
              <button onClick={logout} className="block w-full rounded-md px-3 py-2 text-left text-stone-600 hover:bg-stone-100">Sign out ({user})</button>
            </div>
          </aside>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3 lg:hidden">
              <span className="font-display uppercase tracking-[0.2em]">Studio</span>
              <Button variant="secondary" onClick={() => setMenu(!menu)}>{menu ? 'Close' : 'Menu'}</Button>
            </div>
            <main className="mx-auto max-w-7xl p-4 md:p-8">
              <Routes>
                <Route index element={<Dashboard base={basePath} />} />
                <Route path="sections" element={<SectionsPage />} />
                <Route path="media" element={<MediaPage />} />
                <Route path="videos" element={<VideosPage />} />
                <Route path="stories" element={<StoriesAdmin base={basePath} />} />
                <Route path="stories/:id" element={<StoryEditor base={basePath} />} />
                <Route path="posts" element={<PostsAdmin base={basePath} />} />
                <Route path="posts/:id" element={<PostEditor base={basePath} />} />
                <Route path="enquiries" element={<EnquiriesPage base={basePath} />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="calendar" element={<CalendarPage base={basePath} />} />
                <Route path="bookings" element={<BookingsPage base={basePath} />} />
                <Route path="bookings/:id" element={<BookingEditor base={basePath} />} />
                <Route path="deliveries" element={<DeliveriesPage base={basePath} />} />
                <Route path="tasks" element={<TasksPage />} />
                <Route path="quotes" element={<QuotesPage base={basePath} />} />
                <Route path="quotes/:id" element={<QuoteEditor base={basePath} />} />
                <Route path="finance" element={<FinancePage base={basePath} />} />
                <Route path="*" element={<Navigate to={basePath} replace />} />
              </Routes>
            </main>
          </div>
        </div>
      </AdminDataProvider>
    </ToastProvider>
  );
}

function SidebarBrand() {
  const { logoUrl, siteName } = useBusiness();
  return logoUrl
    ? <img src={logoUrl} alt={siteName || 'Logo'} className="mt-2 max-h-12 max-w-[180px] object-contain" />
    : <p className="font-display text-lg uppercase tracking-[0.2em]">{siteName || 'Sketch Wedding'}</p>;
}
