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
};
