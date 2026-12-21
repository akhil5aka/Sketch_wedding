export function Loading({ className = 'min-h-[50vh]' }) {
  return (
    <div className={`flex items-center justify-center ${className}`}>
      <div className="h-10 w-10 animate-spin rounded-full border border-ink/10 border-t-gold" />
    </div>
  );
}

export function ErrorState({ error, title = 'Something went wrong' }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 pt-24 text-center">
      <h2 className="font-display text-4xl">{error?.status === 404 ? 'Not found' : title}</h2>
      <p className="mt-3 text-ink/60">{error?.status === 404 ? 'This page may have moved or been removed.' : error?.message}</p>
    </div>
  );
}
