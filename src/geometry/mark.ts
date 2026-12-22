import type { Vec2 } from './vec';

/** A place in the drawing a tool points at (drawn with a fixed screen size). */
export interface Mark {
  readonly kind: 'gap' | 'end' | 'branch' | 'crossing' | 'overlap';
  readonly point: Vec2;
}
