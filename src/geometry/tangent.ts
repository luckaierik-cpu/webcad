import { angleOf, isAngleInCcwRange } from './angle';
import { pointOnCircle } from './arc';
import type { ArcShape, CircleShape } from './shapes';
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

/**
 * Tangent points on a circle or arc for lines from point p (TANGENT osnap). Points of an arc
 * outside its CCW range are dropped. p on or inside the curve gives none (no tangent line from it).
 */
export function tangentPointsOnCurve(p: Vec2, curve: CircleShape | ArcShape, tol: number = EPS_POINT): Vec2[] {
  if (distance(p, curve.center) <= curve.r + tol) return [];
  const pts = tangentPointsFromPoint(p, curve.center, curve.r, tol);
  if (curve.kind === 'circle') return pts;
  return pts.filter((t) => isAngleInCcwRange(angleOf(sub(t, curve.center)), curve.start, curve.end));
}
