import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section className="flex min-h-[70vh] flex-col items-center justify-center px-6 pt-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-4 font-display text-5xl">This page wandered off</h1>
      <Link to="/" className="btn-outline mt-10 hover:bg-ink hover:text-ivory">Back home</Link>
    </section>
  );
}
