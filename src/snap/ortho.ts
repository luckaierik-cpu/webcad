import { vec, type Vec2 } from '../geometry/vec';

/** Constrains p to the horizontal or vertical line through base, whichever is closer. */
export function applyOrtho(base: Vec2, p: Vec2): Vec2 {
  return Math.abs(p.x - base.x) >= Math.abs(p.y - base.y) ? vec(p.x, base.y) : vec(base.x, p.y);
}
