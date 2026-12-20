import type { ReactElement } from 'react';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const icons: Record<string, ReactElement> = {
  line: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 20 20 4" />
      <circle cx="4" cy="20" r="1.6" />
      <circle cx="20" cy="4" r="1.6" />
    </svg>
  ),
  pline: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M3 19 9 7l6 9 6-11" />
    </svg>
  ),
  rect: (
    <svg viewBox="0 0 24 24" {...P}>
      <rect x="3.5" y="6.5" width="17" height="11" />
    </svg>
  ),
  circle: (
    <svg viewBox="0 0 24 24" {...P}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 12h8" />
    </svg>
  ),
  arc: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 18A9 9 0 0 1 20 18" />
    </svg>
  ),
  undo: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h10a6 6 0 0 1 0 12h-2" transform="translate(0 -6)" />
    </svg>
  ),
  redo: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="m15 7 5 5-5 5" />
      <path d="M20 12H10a6 6 0 0 0 0 12h2" transform="translate(0 -6)" />
    </svg>
  ),
  zoomExtents: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      <rect x="8" y="8" width="8" height="8" />
    </svg>
  ),
  layers: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="m12 4 9 4.5-9 4.5-9-4.5z" />
      <path d="m3 12.5 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </svg>
  ),
  erase: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  ),
  move: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M12 3v18M3 12h18" />
      <path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
    </svg>
  ),
  copy: (
    <svg viewBox="0 0 24 24" {...P}>
      <rect x="3.5" y="3.5" width="11" height="11" />
      <rect x="9.5" y="9.5" width="11" height="11" strokeDasharray="2.5 2" />
    </svg>
  ),
  rotate: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M19 12a7 7 0 1 1-2.05-4.95" />
      <path d="M19 4v4h-4" />
      <circle cx="12" cy="12" r="1.4" />
    </svg>
  ),
  mirror: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M12 3v18" strokeDasharray="2.5 2" />
      <path d="M9 7 3 17h6zM15 7l6 10h-6z" />
    </svg>
  ),
  offset: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 20V10a6 6 0 0 1 6-6h10" />
      <path d="M9 20v-9a2 2 0 0 1 2-2h9" strokeDasharray="2.5 2" />
    </svg>
  ),
  trim: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M12 3v18" />
      <path d="M3 12h9" />
      <path d="M15 12h6" strokeDasharray="2 2.5" />
      <path d="m16 9 4 6M20 9l-4 6" />
    </svg>
  ),
  extend: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M20 3v18" />
      <path d="M3 12h8" />
      <path d="M11 12h9" strokeDasharray="2.5 2" />
      <path d="m15 9 3 3-3 3" />
    </svg>
  ),
  fillet: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 20V13a8 8 0 0 1 8-8h8" />
      <path d="M4 5v4M4 5h4" strokeDasharray="2 2" />
    </svg>
  ),
  eye: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  ),
  eyeOff: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <path d="M4 20 20 4" />
    </svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24" {...P}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  ),
  unlock: (
    <svg viewBox="0 0 24 24" {...P}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
    </svg>
  ),
};
