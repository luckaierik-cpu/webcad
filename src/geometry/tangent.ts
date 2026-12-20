import { angleOf } from './angle';
import { pointOnCircle } from './arc';
import { EPS_POINT } from './tolerance';
import { distance, sub, type Vec2 } from './vec';

/**
 * Tangent points on a circle for lines through external point p.
 * Inside: none. On the circle (within tol): the point itself projected onto the circle. Outside: two.
 */
export function tangentPointsFromPoint(p: Vec2, center: Vec2, r: number, tol: number = EPS_POINT): Vec2[] {
  const d = distance(p, center);
  if (d < r - tol) return [];
  const base = angleOf(sub(p, center));
  if (Math.abs(d - r) <= tol) return [pointOnCircle(center, r, base)];
  const alpha = Math.acos(r / d);
  return [pointOnCircle(center, r, base + alpha), pointOnCircle(center, r, base - alpha)];
}
