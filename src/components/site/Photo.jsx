import { focusStyle } from '../../lib/format';

// Lighter image files for the visitor's screen size:
// - the site's own photos (/Stories, /seed) have an 800px copy, name.w800.jpeg
// - Cloudinary uploads are resized and converted (WebP/AVIF) on the fly
const CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;
function sources(p) {
  const m = p.url.match(CLOUDINARY);
  if (m) {
    const at = (w) => `${m[1]}f_auto,q_auto,c_limit,w_${w}/${m[2]}`;
    return { src: at(1600), srcSet: [640, 1024, 1600, 2400].filter((w) => w <= (p.width || 2400) || w === 640).map((w) => `${at(w)} ${w}w`).join(', ') };
  }
  if (/^\/(Stories|seed)\/.+\.jpe?g$/i.test(p.url) && p.width > 800) {
    return { src: p.url, srcSet: `${p.url.replace(/\.(jpe?g)$/i, '.w800.$1')} 800w, ${p.url} ${Math.min(p.width, 2200)}w` };
  }
  return { src: p.url };
}

// Renders a placement ({ photo, fit, focusX, focusY }) or a bare photo.
export default function Photo({ item, photo, className = '', style, eager = false, sizes = '100vw', ...rest }) {
  const p = photo || item?.photo;
  if (!p) return null;
  const { src, srcSet } = sources(p);
  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={p.alt || ''}
      width={p.width}
      height={p.height}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      className={className}
      style={{ ...focusStyle(item), ...style }}
      {...rest}
    />
  );
}
