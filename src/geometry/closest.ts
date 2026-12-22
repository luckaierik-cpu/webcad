import { angleOf, isAngleInCcwRange } from './angle';
import { arcEndPoint, arcStartPoint, pointOnCircle } from './arc';
import { isOnPrimitiveBounds } from './intersect';
import { primitivesOf } from './primitives';
import type { AnyShape, Primitive } from './shapes';
import { isInsideText } from './text';
import { EPS_LEN, EPS_POINT } from './tolerance';
import { add, distance, dot, scale, sub, type Vec2 } from './vec';

/** Orthogonal projection of p onto the infinite line a-b (a when the line is degenerate). */
export function footOnLine(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const d = sub(b, a);
  const dd = dot(d, d);
  if (dd < EPS_LEN * EPS_LEN) return a;
  return add(a, scale(d, dot(sub(p, a), d) / dd));
}

/** Nearest point on a bounded primitive. */
export function closestPointOnPrimitive(p: Vec2, prim: Primitive): Vec2 {
  switch (prim.kind) {
    case 'line': {
      const d = sub(prim.p2, prim.p1);
      const dd = dot(d, d);
      if (dd < EPS_LEN * EPS_LEN) return prim.p1;
      const t = Math.min(1, Math.max(0, dot(sub(p, prim.p1), d) / dd));
      return add(prim.p1, scale(d, t));
    }
    case 'circle': {
      const a = distance(p, prim.center) < EPS_LEN ? 0 : angleOf(sub(p, prim.center));
      return pointOnCircle(prim.center, prim.r, a);
    }
    case 'arc': {
      const a = distance(p, prim.center) < EPS_LEN ? prim.start : angleOf(sub(p, prim.center));
      if (isAngleInCcwRange(a, prim.start, prim.end)) return pointOnCircle(prim.center, prim.r, a);
      const s = arcStartPoint(prim);
      const e = arcEndPoint(prim);
      return distance(p, s) <= distance(p, e) ? s : e;
    }
  }
}

/** Nearest point on a shape and its distance. A text is a filled box. */
export function closestPointOnShape(p: Vec2, shape: AnyShape): { point: Vec2; distance: number } | null {
  if (shape.kind === 'text' && isInsideText(shape, p)) return { point: p, distance: 0 };
  let best: { point: Vec2; distance: number } | null = null;
  for (const prim of primitivesOf(shape)) {
    const q = closestPointOnPrimitive(p, prim);
    const d = distance(p, q);
    if (!best || d < best.distance) best = { point: q, distance: d };
  }
  return best;
}

export const distanceToShape = (p: Vec2, shape: AnyShape): number => closestPointOnShape(p, shape)?.distance ?? Infinity;

/**
 * Feet of perpendiculars from p onto a bounded primitive (points where the line from p meets the
 * primitive at a right angle). Lines: the foot if it lies on the segment. Circles/arcs: the two
 * radial points (filtered to the arc's extent).
 */
export function perpendicularPoints(p: Vec2, prim: Primitive, tol: number = EPS_POINT): Vec2[] {
  if (prim.kind === 'line') {
    const f = footOnLine(p, prim.p1, prim.p2);
    return isOnPrimitiveBounds(f, prim, tol) ? [f] : [];
  }
  if (distance(p, prim.center) < EPS_POINT) return [];
  const a = angleOf(sub(p, prim.center));
  const pts = [pointOnCircle(prim.center, prim.r, a), pointOnCircle(prim.center, prim.r, a + Math.PI)];
  return prim.kind === 'arc' ? pts.filter((q) => isOnPrimitiveBounds(q, prim, tol)) : pts;
}
