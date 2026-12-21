import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { backgroundSrc, command, thumb } from './youtube';

// Fills its parent like `object-fit: cover`, autoplays muted and loops.
// The iframe is only created when the section scrolls near the viewport and
// is paused when it leaves, so pages stay fast.
const YouTubeBackground = forwardRef(function YouTubeBackground({ videoId, className = '', zoom = 1.18, onReady }, ref) {
  const box = useRef(null);
  const frame = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = box.current;
    const io = new IntersectionObserver(([e]) => {
      setVisible(e.isIntersecting);
      if (e.isIntersecting) setNear(true);
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (loaded) command(frame.current, visible ? 'playVideo' : 'pauseVideo');
  }, [visible, loaded]);

  // Reveal the film only once YouTube reports it is really playing, so its
  // start-up controls and spinner stay hidden under the poster image.
  useEffect(() => {
    if (!near) return;
    let timer;
    const reveal = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setLoaded(true);
        onReady?.();
      }, 1200);
    };
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      try {
        const msg = JSON.parse(e.data);
        if (msg.event === 'onStateChange' ? msg.info === 1 : msg.info?.playerState === 1) reveal();
      } catch {
        /* not a YouTube message */
      }
    };
    window.addEventListener('message', onMessage);
    const fallback = setTimeout(() => setLoaded(true), 8000);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      clearTimeout(fallback);
    };
  }, [near, onReady]);

  useEffect(() => {
    if (typeof ref === 'function') ref(frame.current);
    else if (ref) ref.current = frame.current;
  });

  // Cover maths: the 16:9 player is scaled up until it fills the box, plus a
  // little zoom to hide YouTube's title bar and logo at the edges.
  const ratio = 16 / 9;
  const w = size.w / size.h > ratio ? size.w : size.h * ratio;
  const h = w / ratio;

  return (
    <div ref={box} className={`absolute inset-0 overflow-hidden bg-ink ${className}`} aria-hidden="true">
      <img src={thumb(videoId, 'maxresdefault')} onError={(e) => { e.currentTarget.src = thumb(videoId); }} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {near && size.w > 0 && (
        <iframe
          ref={frame}
          src={backgroundSrc(videoId)}
          title="Background film"
          tabIndex={-1}
          allow="autoplay; encrypted-media; picture-in-picture"
          onLoad={(e) => {
            // Subscribe to the player's state events (see the message listener above).
            e.currentTarget.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: videoId }), '*');
          }}
          className={`pointer-events-none absolute left-1/2 top-1/2 border-0 transition-opacity duration-1000 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          style={{ width: w * zoom, height: h * zoom, transform: 'translate(-50%, -50%)' }}
        />
      )}
    </div>
  );
});

export default YouTubeBackground;
