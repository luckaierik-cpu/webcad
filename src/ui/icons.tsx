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
  text: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M5 8V5h14v3M12 5v14M9 19h6" />
    </svg>
  ),
  contour: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v5" />
      <path d="M4 8v8a4 4 0 0 0 4 4h4" strokeDasharray="3 3" />
      <path d="M14 14l7 3-3 1-1 3z" />
    </svg>
  ),
  holes: (
    <svg viewBox="0 0 24 24" {...P}>
      <circle cx="7" cy="7" r="3" />
      <circle cx="17" cy="7" r="3" />
      <circle cx="7" cy="17" r="3" />
      <circle cx="17" cy="17" r="3" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 14V4h16v16H10" />
      <circle cx="4" cy="20" r="2.5" />
      <path d="M8.5 11.5l3 3 5-6" />
    </svg>
  ),
  editText: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M3 7V4h11v3M8.5 4v13M6.5 17h4" />
      <path d="M13 20l1-3.5 6-6 2.5 2.5-6 6z" />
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
  scale: (
    <svg viewBox="0 0 24 24" {...P}>
      <rect x="3.5" y="12.5" width="8" height="8" />
      <rect x="3.5" y="3.5" width="17" height="17" strokeDasharray="2.5 2" />
      <path d="M11.5 12.5 18 6M14 6h4v4" />
    </svg>
  ),
  array: (
    <svg viewBox="0 0 24 24" {...P}>
      <rect x="4" y="14" width="6" height="6" />
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM14 14h6v6h-6z" strokeDasharray="2.5 2" />
    </svg>
  ),
  explode: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M8 4h8M8 20h8M4 8v8M20 8v8" />
      <path d="m9.5 9.5 5 5M14.5 9.5l-5 5" />
    </svg>
  ),
  join: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M3.5 19 12 7l8.5 12" />
      <circle cx="12" cy="7" r="2.6" />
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
  dimLinear: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 20v-9M20 20v-9" />
      <path d="M4 14h16" />
      <path d="m7 12-3 2 3 2M17 12l3 2-3 2" />
      <path d="M9 9h6" strokeWidth={1.4} />
    </svg>
  ),
  dimAligned: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="m3 15 6-6M15 21l6-6" strokeDasharray="2 1.6" />
      <path d="M6 12 18 18" transform="translate(0 -4) rotate(-45 12 15)" />
      <path d="M5 13 13 5" />
      <path d="M13 5l-3.5 .8M13 5l-.8 3.5M5 13l3.5-.8M5 13l.8-3.5" />
    </svg>
  ),
  dimRadius: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 20A16 16 0 0 1 20 4" />
      <path d="M4 4l10.5 10.5" transform="translate(16 16) rotate(180)" />
      <path d="M16.2 15.3 9 8" />
      <path d="m16.3 15.4-3.6-.6M16.3 15.4l-.6-3.6" />
    </svg>
  ),
  dimDiameter: (
    <svg viewBox="0 0 24 24" {...P}>
      <circle cx="12" cy="12" r="8" />
      <path d="M6.3 17.7 17.7 6.3" />
      <path d="m17.7 6.3-3.6.7M17.7 6.3l-.7 3.6M6.3 17.7l3.6-.7M6.3 17.7l.7-3.6" />
    </svg>
  ),
  newDrawing: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4M12 11v6M9 14h6" />
    </svg>
  ),
  open: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M3 7h6l2 2h10v10H3z" />
      <path d="M12 17v-5M9.5 14 12 11.5 14.5 14" />
    </svg>
  ),
  save: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 4h13l3 3v13H4z" />
      <path d="M8 4v5h8V4M8 20v-6h8v6" />
    </svg>
  ),
  dxfExport: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M6 3h8l4 4v6M6 3v18h7" />
      <path d="M18 15v6M15 18l3 3 3-3" />
    </svg>
  ),
  dxfImport: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M6 3h8l4 4v6M6 3v18h7" />
      <path d="M18 21v-6M15 18l3-3 3 3" />
    </svg>
  ),
  camSetup: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </svg>
  ),
  stock: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M4 9l8-4 8 4-8 4zM4 9v6l8 4 8-4V9M12 13v6" />
    </svg>
  ),
  datum: (
    <svg viewBox="0 0 24 24" {...P}>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M2.5 12h19M12 2.5v19" />
      <path d="M12 12V5.5A6.5 6.5 0 0 1 18.5 12zM12 12v6.5A6.5 6.5 0 0 1 5.5 12z" fill="currentColor" stroke="none" />
    </svg>
  ),
  camTools: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M8 3h8v5H8zM9.5 8v9l2.5 4 2.5-4V8" />
      <path d="m9.5 13 5-3M9.5 17l5-3" />
    </svg>
  ),
  drill: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M12 2v13l-2-2M12 15l2-2M10 5l4 2M10 9l4 2" />
      <path d="M3 15h5v6M21 15h-5v6M8 21h8" />
    </svg>
  ),
  camOperations: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M3.5 6h2M3.5 12h2M3.5 18h2" />
    </svg>
  ),
  up: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  ),
  down: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  ),
  klartextExport: (
    <svg viewBox="0 0 24 24" {...P}>
      <path d="M6 3h8l4 4v5M6 3v18h6" />
      <path d="M9 9v6M13 9v6M9 12h4" />
      <path d="M18 15v6M15 18l3 3 3-3" />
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
