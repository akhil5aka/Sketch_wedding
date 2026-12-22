import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Outlet, useLocation } from 'react-router-dom';
import { SiteProvider } from './components/site/SiteContext';
import Navbar from './components/site/Navbar';
import Footer from './components/site/Footer';
import { Loading } from './components/site/Status';
import HomePage from './pages/HomePage';
import StoriesPage from './pages/StoriesPage';
import StoryPage from './pages/StoryPage';
import PortfolioPage from './pages/PortfolioPage';
import AboutPage from './pages/AboutPage';
import FilmsPage from './pages/FilmsPage';
import BlogPage from './pages/BlogPage';
import BlogPostPage from './pages/BlogPostPage';
import ContactPage from './pages/ContactPage';
import NotFoundPage from './pages/NotFoundPage';
import PackagesPage from './pages/PackagesPage';
import ReviewsPage from './pages/ReviewsPage';
import LocationPage from './pages/LocationPage';
import SeoSync from './lib/SeoSync';

// The admin portal is not linked anywhere on the site and is loaded as a
// separate bundle, so visitors never download it. Change the URL with
// VITE_ADMIN_PATH in .env (default /studio).
const AdminApp = lazy(() => import('./admin/AdminApp'));
// Private client pages (quotation, booking page, gallery): loaded on demand.
const QuotePage = lazy(() => import('./pages/client/QuotePage'));
const ClientPage = lazy(() => import('./pages/client/ClientPage'));
const GalleryPage = lazy(() => import('./pages/client/GalleryPage'));
const lazyPage = (el) => <Suspense fallback={<Loading className="h-screen" />}>{el}</Suspense>;
const ADMIN_PATH = (import.meta.env.VITE_ADMIN_PATH || '/studio').replace(/\/$/, '');

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function SiteLayout() {
  return (
    <SiteProvider>
      <Navbar />
      <main className="min-h-screen">
        <Outlet />
      </main>
      <Footer />
    </SiteProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <SeoSync />
      <Routes>
        <Route
          path={`${ADMIN_PATH}/*`}
          element={
            <Suspense fallback={<Loading className="h-screen" />}>
              <AdminApp basePath={ADMIN_PATH} />
            </Suspense>
          }
        />
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/stories" element={<StoriesPage />} />
          <Route path="/story/:slug" element={<StoryPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/films" element={<FilmsPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/packages" element={<PackagesPage />} />
          <Route path="/reviews" element={<ReviewsPage />} />
          <Route path="/wedding-photographer/:slug" element={<LocationPage />} />
          <Route path="/q/:token" element={lazyPage(<QuotePage />)} />
          <Route path="/client/:token" element={lazyPage(<ClientPage />)} />
          <Route path="/gallery/:token" element={lazyPage(<GalleryPage />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
