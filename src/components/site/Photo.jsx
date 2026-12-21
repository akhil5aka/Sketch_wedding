import { focusStyle } from '../../lib/format';

// Renders a placement ({ photo, fit, focusX, focusY }) or a bare photo.
export default function Photo({ item, photo, className = '', style, eager = false, ...rest }) {
  const p = photo || item?.photo;
  if (!p) return null;
  return (
    <img
      src={p.url}
      alt={p.alt || ''}
      width={p.width}
      height={p.height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={className}
      style={{ ...focusStyle(item), ...style }}
      {...rest}
    />
  );
}
