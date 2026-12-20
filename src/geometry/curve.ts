import { angleOf, normalizeAngle, TAU } from './angle';
import { arcSweep, pointOnCircle } from './arc';
import { bulgeToArc } from './bulge';
import { closestPointOnPrimitive } from './closest';
import { polylineSegment, segmentCount, vertexPoint } from './polyline';
import {
  arcShape,
  lineShape,
  polylineShape,
  type PolyVertex,
  type PolylineShape,
  type Shape,
} from './shapes';
import { EPS_LEN, EPS_PARAM, EPS_POINT } from './tolerance';
import { distance, dot, lerp, sub, type Vec2 } from './vec';

/**
 * Parametrization of curves used by trim/extend/fillet:
 * - line: t ∈ [0, 1] from p1 to p2
 * - arc: fraction of the CCW sweep ∈ [0, 1]
 * - circle: angle / 2π ∈ [0, 1), cyclic
 * - polyline: u ∈ [0, n] (segment index + local fraction), cyclic with period n when closed
 */
export interface ParamRange {
  readonly max: number;
  readonly cyclic: boolean;
}

export function paramRange(s: Shape): ParamRange {
  switch (s.kind) {
    case 'line':
    case 'arc':
      return { max: 1, cyclic: false };
    case 'circle':
      return { max: 1, cyclic: true };
    case 'polyline':
      return { max: segmentCount(s), cyclic: s.closed };
  }
}

/** Fraction of angle a on a CCW sweep from start; points in the gap map to the nearer end. */
function arcFraction(a: number, start: number, sweep: number): number {
  const f = normalizeAngle(a - start) / sweep;
  if (f <= 1) return f;
  return f - 1 < TAU / sweep - f ? 1 : 0;
}

/** Point at local fraction f along polyline segment i (in the polyline's direction). */
export function polySegmentPoint(pl: PolylineShape, i: number, f: number): Vec2 {
  const n = pl.vertices.length;
  const v1 = pl.vertices[i]!;
  const v2 = pl.vertices[(i + 1) % n]!;
  const p1 = vertexPoint(v1);
  const p2 = vertexPoint(v2);
  const ba = bulgeToArc(p1, p2, v1.bulge);
  if (!ba) return lerp(p1, p2, f);
  const sw = arcSweep(ba.arc);
  const ang = ba.reversed ? ba.arc.end - f * sw : ba.arc.start + f * sw;
  return pointOnCircle(ba.arc.center, ba.arc.r, ang);
}

/** Local fraction of the point on polyline segment i nearest to p. */
function polySegmentParam(pl: PolylineShape, i: number, p: Vec2): number {
  const n = pl.vertices.length;
  const p1 = vertexPoint(pl.vertices[i]!);
  const p2 = vertexPoint(pl.vertices[(i + 1) % n]!);
  const ba = bulgeToArc(p1, p2, pl.vertices[i]!.bulge);
  if (!ba) return lineParam(p1, p2, p, true);
  const sw = arcSweep(ba.arc);
  const ang = angleOf(sub(p, ba.arc.center));
  const f = arcFraction(ang, ba.arc.start, sw);
  return ba.reversed ? 1 - f : f;
}

function lineParam(p1: Vec2, p2: Vec2, p: Vec2, clamp: boolean): number {
  const d = sub(p2, p1);
  const dd = dot(d, d);
  if (dd < EPS_LEN * EPS_LEN) return 0;
  const t = dot(sub(p, p1), d) / dd;
  return clamp ? Math.min(1, Math.max(0, t)) : t;
}

/** Parameter of the point on the shape nearest to p (clamped to the shape's range). */
export function paramOf(s: Shape, p: Vec2): number {
  switch (s.kind) {
    case 'line':
      return lineParam(s.p1, s.p2, p, true);
    case 'circle':
      return distance(p, s.center) < EPS_LEN ? 0 : angleOf(sub(p, s.center)) / TAU;
    case 'arc':
      return arcFraction(angleOf(sub(p, s.center)), s.start, arcSweep(s));
    case 'polyline': {
      const n = segmentCount(s);
      let best = Infinity;
      let u = 0;
      for (let i = 0; i < n; i++) {
        const prim = polylineSegment(s, i);
        if (!prim) continue;
        const d = distance(p, closestPointOnPrimitive(p, prim));
        if (d < best) {
          best = d;
          u = i + polySegmentParam(s, i, p);
        }
      }
      return s.closed && u >= n ? u - n : u;
    }
  }
}

/** Point at parameter u. */
export function pointAt(s: Shape, u: number): Vec2 {
  switch (s.kind) {
    case 'line':
      return lerp(s.p1, s.p2, u);
    case 'circle':
      return pointOnCircle(s.center, s.r, u * TAU);
    case 'arc':
      return pointOnCircle(s.center, s.r, s.start + u * arcSweep(s));
    case 'polyline': {
      const n = segmentCount(s);
      if (n === 0) return vertexPoint(s.vertices[0]!);
      let w = s.closed ? ((u % n) + n) % n : Math.min(n, Math.max(0, u));
      if (!s.closed && w >= n) w = n;
      const i = Math.min(n - 1, Math.floor(w));
      return polySegmentPoint(s, i, w - i);
    }
  }
}

/** Bulge of a part (fraction frac of the included angle) of an arc segment with bulge b. */
export const partialBulge = (b: number, frac: number): number => (b === 0 ? 0 : Math.tan(frac * Math.atan(b)));

/** Removes consecutive coincident vertices (keeping the bulge of the following segment). */
export function cleanVertices(vertices: readonly PolyVertex[], closed: boolean): PolyVertex[] {
  const out: PolyVertex[] = [];
  for (let k = 0; k < vertices.length; k++) {
    const v = vertices[k]!;
    const next = vertices[k + 1];
    if (next && distance(vertexPoint(v), vertexPoint(next)) < EPS_POINT) {
      // Segment v→next has zero length; the last vertex of an open polyline keeps its position.
      if (k + 1 === vertices.length - 1 && !closed) {
        out.push({ ...v, bulge: 0 });
        k++;
      }
      continue;
    }
    out.push(v);
  }
  if (closed && out.length > 1) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (distance(vertexPoint(first), vertexPoint(last)) < EPS_POINT) out.pop();
  }
  return out;
}

/**
 * The part of the shape between parameters u0 and u1. For cyclic shapes u1 ≤ u0 wraps through
 * the seam. Circles yield arcs, closed polylines yield open polylines.
 */
export function subShape(s: Shape, u0: number, u1: number): Shape {
  switch (s.kind) {
    case 'line':
      return lineShape(lerp(s.p1, s.p2, u0), lerp(s.p1, s.p2, u1));
    case 'arc': {
      const sw = arcSweep(s);
      return arcShape(s.center, s.r, normalizeAngle(s.start + u0 * sw), normalizeAngle(s.start + u1 * sw));
    }
    case 'circle':
      return arcShape(s.center, s.r, normalizeAngle(u0 * TAU), normalizeAngle(u1 * TAU));
    case 'polyline':
      return polylineSub(s, u0, u1);
  }
}

function polylineSub(pl: PolylineShape, u0: number, u1In: number): PolylineShape {
  const n = segmentCount(pl);
  let u1 = u1In;
  if (pl.closed && u1 <= u0) u1 += n;
  const verts: PolyVertex[] = [];
  let u = u0;
  // Guard against an endless loop on pathological input.
  for (let guard = 0; u < u1 - EPS_PARAM && guard <= 2 * n + 2; guard++) {
    const k = Math.floor(u + EPS_PARAM);
    const segEnd = Math.min(k + 1, u1);
    const f0 = Math.max(0, u - k);
    const f1 = segEnd - k;
    const i = ((k % n) + n) % n;
    const p = polySegmentPoint(pl, i, f0);
    verts.push({ x: p.x, y: p.y, bulge: partialBulge(pl.vertices[i]!.bulge, f1 - f0) });
    u = segEnd;
  }
  const end = pointAt(pl, u1);
  verts.push({ x: end.x, y: end.y, bulge: 0 });
  return polylineShape(cleanVertices(verts, false), false);
}

/** Start and end points of an open shape (null for circles and closed polylines). */
export function shapeEnds(s: Shape): [Vec2, Vec2] | null {
  const r = paramRange(s);
  if (r.cyclic) return null;
  return [pointAt(s, 0), pointAt(s, r.max)];
}
