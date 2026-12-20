import { angleOf, isAngleInCcwRange } from './angle';
import { primitivesOf } from './primitives';
import type { Primitive, Shape } from './shapes';
import { EPS_LEN, EPS_POINT } from './tolerance';
import { add, cross, distance, dot, length, scale, sub, type Vec2 } from './vec';

export interface LineHit {
  readonly p: Vec2;
  /** Parameter on the first line (0 at a1, 1 at a2). */
  readonly t: number;
  /** Parameter on the second line (0 at b1, 1 at b2). */
  readonly u: number;
}

/** Intersection of two infinite lines; null when parallel or degenerate. */
export function lineLineIntersection(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): LineHit | null {
  const r = sub(a2, a1);
  const s = sub(b2, b1);
  const denom = cross(r, s);
  const lr = length(r);
  const ls = length(s);
  if (lr < EPS_LEN || ls < EPS_LEN) return null;
  // Parallel when the sine of the angle between them vanishes.
  if (Math.abs(denom) <= EPS_LEN * lr * ls) return null;
  const qp = sub(b1, a1);
  const t = cross(qp, s) / denom;
  const u = cross(qp, r) / denom;
  return { p: add(a1, scale(r, t)), t, u };
}

/** Intersections of an infinite line with a circle. Tangency yields one point. */
export function lineCircleIntersection(
  a1: Vec2,
  a2: Vec2,
  center: Vec2,
  r: number,
  tol: number = EPS_POINT,
): { p: Vec2; t: number }[] {
  const d = sub(a2, a1);
  const dd = dot(d, d);
  if (dd < EPS_LEN * EPS_LEN) return [];
  const tFoot = dot(sub(center, a1), d) / dd;
  const foot = add(a1, scale(d, tFoot));
  const h = distance(center, foot);
  if (h > r + tol) return [];
  if (Math.abs(h - r) <= tol) return [{ p: foot, t: tFoot }];
  const s = Math.sqrt(r * r - h * h) / Math.sqrt(dd);
  return [
    { p: add(a1, scale(d, tFoot - s)), t: tFoot - s },
    { p: add(a1, scale(d, tFoot + s)), t: tFoot + s },
  ];
}

/** Intersections of two full circles. Concentric circles yield none; tangency yields one point. */
export function circleCircleIntersection(c1: Vec2, r1: number, c2: Vec2, r2: number, tol: number = EPS_POINT): Vec2[] {
  const d = distance(c1, c2);
  if (d < EPS_POINT) return [];
  if (d > r1 + r2 + tol || d < Math.abs(r1 - r2) - tol) return [];
  const ex = scale(sub(c2, c1), 1 / d);
  const ey = { x: -ex.y, y: ex.x };
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const tangent = Math.abs(d - (r1 + r2)) <= tol || Math.abs(d - Math.abs(r1 - r2)) <= tol;
  const h2 = r1 * r1 - a * a;
  const base = add(c1, scale(ex, a));
  if (tangent || h2 <= 0) return [base];
  const h = Math.sqrt(h2);
  return [add(base, scale(ey, h)), add(base, scale(ey, -h))];
}

/** True if point p (assumed to lie on the primitive's carrier curve) lies within the primitive's bounds. */
export function isOnPrimitiveBounds(p: Vec2, prim: Primitive, tol: number = EPS_POINT): boolean {
  switch (prim.kind) {
    case 'line': {
      const d = sub(prim.p2, prim.p1);
      const L = length(d);
      if (L < EPS_LEN) return distance(p, prim.p1) <= tol;
      const t = dot(sub(p, prim.p1), d) / (L * L);
      const e = tol / L;
      return t >= -e && t <= 1 + e;
    }
    case 'circle':
      return true;
    case 'arc':
      return isAngleInCcwRange(angleOf(sub(p, prim.center)), prim.start, prim.end, tol / prim.r);
  }
}

/** Intersections of the infinite/full carrier curves of two primitives (lines unbounded, arcs as circles). */
export function intersectCarriers(a: Primitive, b: Primitive, tol: number = EPS_POINT): Vec2[] {
  if (a.kind === 'line' && b.kind === 'line') {
    const h = lineLineIntersection(a.p1, a.p2, b.p1, b.p2);
    return h ? [h.p] : [];
  }
  if (a.kind === 'line') {
    const c = b as Exclude<Primitive, { kind: 'line' }>;
    return lineCircleIntersection(a.p1, a.p2, c.center, c.r, tol).map((h) => h.p);
  }
  if (b.kind === 'line') return intersectCarriers(b, a, tol);
  return circleCircleIntersection(a.center, a.r, b.center, b.r, tol);
}

/** Intersections of two bounded primitives. */
export function intersectPrimitives(a: Primitive, b: Primitive, tol: number = EPS_POINT): Vec2[] {
  return intersectCarriers(a, b, tol).filter((p) => isOnPrimitiveBounds(p, a, tol) && isOnPrimitiveBounds(p, b, tol));
}

/** Removes points closer than tol to an earlier point. */
export function dedupePoints(points: readonly Vec2[], tol: number = EPS_POINT): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) if (!out.some((q) => distance(p, q) <= tol)) out.push(p);
  return out;
}

/** Intersections of two shapes (bounded), deduplicated. */
export function intersectShapes(a: Shape, b: Shape, tol: number = EPS_POINT): Vec2[] {
  const pa = primitivesOf(a);
  const pb = primitivesOf(b);
  const pts: Vec2[] = [];
  for (const x of pa) for (const y of pb) pts.push(...intersectPrimitives(x, y, tol));
  return dedupePoints(pts, tol);
}

/** Self-intersections between non-adjacent segments of a single shape (polylines only). */
export function selfIntersections(shape: Shape, tol: number = EPS_POINT): Vec2[] {
  if (shape.kind !== 'polyline') return [];
  const prims = primitivesOf(shape);
  const n = prims.length;
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (shape.closed && i === 0 && j === n - 1) continue; // adjacent through closure
      const a = prims[i];
      const b = prims[j];
      if (a && b) pts.push(...intersectPrimitives(a, b, tol));
    }
  }
  return dedupePoints(pts, tol);
}
