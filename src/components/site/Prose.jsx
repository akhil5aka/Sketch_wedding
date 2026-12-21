import { textBlocks } from '../../lib/format';

export default function Prose({ text, className = '' }) {
  return (
    <div className={className}>
      {textBlocks(text).map((b, i) =>
        b.type === 'h' ? (
          <h3 key={i} className="mb-4 mt-10 font-display text-2xl md:text-3xl first:mt-0">{b.text}</h3>
        ) : (
          <p key={i} className="mb-5 whitespace-pre-line text-[17px] font-light leading-8 text-ink/80">{b.text}</p>
        ),
      )}
    </div>
  );
}
