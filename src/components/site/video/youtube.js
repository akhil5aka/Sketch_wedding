export const thumb = (id, q = 'hqdefault') => `https://i.ytimg.com/vi/${id}/${q}.jpg`;

// Muted, looping, chrome-less embed for autoplaying backgrounds.
export function backgroundSrc(id) {
  const p = new URLSearchParams({
    autoplay: '1', mute: '1', loop: '1', playlist: id, controls: '0', playsinline: '1',
    rel: '0', modestbranding: '1', iv_load_policy: '3', disablekb: '1', fs: '0', enablejsapi: '1',
  });
  return `https://www.youtube-nocookie.com/embed/${id}?${p}`;
}

export const playerSrc = (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;

// Send a command to an embed created with enablejsapi=1.
export function command(iframe, func, args = []) {
  iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
}
