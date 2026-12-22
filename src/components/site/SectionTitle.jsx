export default function SectionTitle({ eyebrow, title, children, light = false, className = '' }) {
  return (
    <div className={`mx-auto mb-12 max-w-3xl text-center ${className}`}>
      {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
      <h2 className={`font-display text-3xl uppercase tracking-[0.1em] sm:text-4xl sm:tracking-[0.12em] md:text-5xl ${light ? 'text-white' : 'text-ink'}`}>{title}</h2>
      <div className="mx-auto mt-6 h-px w-16 bg-gold" />
      {children && <div className={`mt-6 text-lg font-light leading-relaxed ${light ? 'text-white/80' : 'text-ink/70'}`}>{children}</div>}
    </div>
  );
}
