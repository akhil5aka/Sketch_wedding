// Shared between the server (validation) and the client (admin + site rendering).
// Each "section" is a slot on the public site the admin can fill with photos.

export const SECTIONS = {
  'home-hero': {
    label: 'Home · Hero slideshow',
    page: 'Home',
    description:
      'Full-screen slideshow at the very top of the home page. Landscape photos (3:2 or wider) fill the screen best; set the focal point so faces stay in frame on phones.',
    kind: 'slider',
    prefer: 'landscape',
    max: 8,
  },
  'home-intro': {
    label: 'Home · Intro photo trio',
    page: 'Home',
    description: 'Three photos shown beside the welcome text. Portrait photos look best here.',
    kind: 'grid',
    prefer: 'portrait',
    max: 3,
  },
  'home-banner': {
    label: 'Home · Films banner background',
    page: 'Home',
    description: 'Single wide background image behind the "Wedding Films" call-to-action.',
    kind: 'single',
    prefer: 'landscape',
    max: 1,
  },
  'home-showcase': {
    label: 'Home · Featured gallery',
    page: 'Home',
    description:
      'Ratio-aware gallery on the home page. Photos marked "Auto" are packed into rows by their shape; use Full / Large / Medium / Small to give a photo its own row.',
    kind: 'gallery',
    max: 40,
  },
  portfolio: {
    label: 'Portfolio page',
    page: 'Portfolio',
    description: 'The main portfolio gallery. Same ratio-aware layout as the featured gallery.',
    kind: 'gallery',
    max: 300,
  },
  about: {
    label: 'About page · Photo strip',
    page: 'About',
    description: 'Up to four photos shown on the About page.',
    kind: 'grid',
    max: 4,
  },
};

export const SIZES = ['auto', 'full', 'large', 'medium', 'small'];
export const ALIGNS = ['left', 'center', 'right'];
export const FITS = ['cover', 'contain'];

export const SIZE_LABELS = {
  auto: 'Auto (pack by ratio)',
  full: 'Full width',
  large: 'Large · 75%',
  medium: 'Medium · 50%',
  small: 'Small · 33%',
};

export const SIZE_WIDTH = { full: 100, large: 75, medium: 50, small: 33.333 };

export function orientationOf(ratio) {
  if (ratio >= 1.9) return 'panorama';
  if (ratio >= 1.15) return 'landscape';
  if (ratio > 0.87) return 'square';
  return 'portrait';
}

export function ratioAdvice(ratio) {
  switch (orientationOf(ratio)) {
    case 'panorama':
      return 'Panorama: best as a hero slide or a full-width row.';
    case 'landscape':
      return 'Landscape: good for the hero, full-width rows, or packed in rows of two.';
    case 'square':
      return 'Square: sits well next to anything.';
    default:
      return 'Portrait: pair it with other portraits (Auto), or give it a Medium / Small row of its own. Avoid using it as a hero slide.';
  }
}

export function suggestedSize(ratio) {
  return orientationOf(ratio) === 'panorama' ? 'full' : 'auto';
}

export function ratioLabel(width, height) {
  const r = width / height;
  const known = [
    [16 / 9, '16:9'], [3 / 2, '3:2'], [4 / 3, '4:3'], [5 / 4, '5:4'], [1, '1:1'],
    [4 / 5, '4:5'], [3 / 4, '3:4'], [2 / 3, '2:3'], [9 / 16, '9:16'], [21 / 9, '21:9'], [3, '3:1'],
  ];
  for (const [v, l] of known) if (Math.abs(r - v) < 0.02) return l;
  return r.toFixed(2) + ':1';
}

export const STORY_CATEGORIES = ['Wedding', 'Intimate Wedding', 'Destination Wedding', 'Engagement', 'Pre-Wedding', 'Reception'];
