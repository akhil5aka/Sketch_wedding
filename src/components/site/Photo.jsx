import { useState } from 'react';
import { focusStyle } from '../../lib/format';

// Lighter image files for the visitor's screen size:
// - the site's own photos (/Stories, /seed) have an 800px copy, name.w800.jpeg
// - Cloudinary uploads are resized and converted (WebP/AVIF) on the fly
// - gallery photos may carry smaller WebP copies in p.variants ([{ w, url }], ascending)
const CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;
function sources(p) {
  const m = p.url.match(CLOUDINARY);
  if (m) {
    const at = (w) => `${m[1]}f_auto,q_auto,c_limit,w_${w}/${m[2]}`;
    return { src: at(1600), srcSet: [640, 1024, 1600, 2400].filter((w) => w <= (p.width || 2400) || w === 640).map((w) => `${at(w)} ${w}w`).join(', ') };
  }
  if (p.variants?.length) {
    const list = p.variants.filter((v) => v?.url && v.w > 0 && (!p.width || v.w < p.width));
    if (list.length) {
      const mid = list.find((v) => v.w >= 1024 && v.w <= 1600) || list.filter((v) => v.w <= 1600).pop() || list[0];
      const full = p.width ? [`${p.url} ${p.width}w`] : [];
      return { src: mid.url, srcSet: [...list.map((v) => `${v.url} ${v.w}w`), ...full].join(', ') };
    }
  }
  if (/^\/(Stories|seed)\/.+\.jpe?g$/i.test(p.url) && p.width > 800) {
    return { src: p.url, srcSet: `${p.url.replace(/\.(jpe?g)$/i, '.w800.$1')} 800w, ${p.url} ${Math.min(p.width, 2200)}w` };
  }
  return { src: p.url };
}

// Renders a placement ({ photo, fit, focusX, focusY }) or a bare photo. An
// image that fails to load is hidden instead of showing a broken-image icon.
export default function Photo({ item, photo, className = '', style, eager = false, sizes = '100vw', onError, ...rest }) {
  const [failed, setFailed] = useState('');
  const p = photo || item?.photo;
  if (!p?.url) return null;
  const { src, srcSet } = sources(p);
  if (failed === src) return null;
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
      onError={(e) => {
        setFailed(src);
        onError?.(e);
      }}
      {...rest}
    />
  );
}
