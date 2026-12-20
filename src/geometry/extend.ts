import { angleOf, normalizeAngle, TAU } from './angle';
import { arcSweep, pointOnCircle } from './arc';
import { bulgeFromSweep, bulgeToArc } from './bulge';
import { paramOf, paramRange } from './curve';
import { intersectCarriers, isOnPrimitiveBounds } from './intersect';
import { polylineSegment, segmentCount, vertexPoint } from './polyline';
import { primitivesOf } from './primitives';
import {
  arcShape,
  circleShape,
  lineShape,
  polylineShape,
  type ArcShape,
  type LineShape,
  type PolylineShape,
  type Shape,
} from './shapes';
import { EPS_ANGLE, EPS_LEN, EPS_POINT } from './tolerance';
import { distance, dot, sub, type Vec2 } from './vec';

export type ExtendResult =
  | { readonly ok: true; readonly shape: Shape }
  | { readonly ok: false; readonly reason: 'notExtendable' | 'noBoundary' };

/** Points where a primitive's carrier (infinite line / full circle) meets the bounded boundaries. */
function carrierHits(carrier: LineShape | ArcShape, boundaries: readonly Shape[]): Vec2[] {
  const c = carrier.kind === 'arc' ? circleShape(carrier.center, carrier.r) : carrier;
  const out: Vec2[] = [];
  for (const b of boundaries) {
    for (const prim of primitivesOf(b)) {
      for (const p of intersectCarriers(c, prim)) if (isOnPrimitiveBounds(p, prim)) out.push(p);
    }
  }
  return out;
}

/** New endpoint for extending the line's end (atEnd: p2 side, else p1 side), or null. */
function extendLineEnd(l: LineShape, atEnd: boolean, boundaries: readonly Shape[]): Vec2 | null {
  const d = sub(l.p2, l.p1);
  const dd = dot(d, d);
  if (dd < EPS_LEN * EPS_LEN) return null;
  const eps = EPS_POINT / Math.sqrt(dd);
  let best: { p: Vec2; t: number } | null = null;
  for (const p of carrierHits(l, boundaries)) {
    const t = dot(sub(p, l.p1), d) / dd;
    // Boundaries already reached (touching the endpoint) are skipped, the next one is used.
    if (atEnd ? t <= 1 + eps : t >= -eps) continue;
    const key = atEnd ? t : -t;
    if (!best || key < (atEnd ? best.t : -best.t)) best = { p, t };
  }
  return best?.p ?? null;
}

/** Extends a CCW arc at its end (atEnd) or start along its circle; returns the new arc or null. */
function extendArcEnd(a: ArcShape, atEnd: boolean, boundaries: readonly Shape[]): ArcShape | null {
  const sweep = arcSweep(a);
  const gapMax = TAU - sweep;
  const eps = EPS_POINT / a.r + EPS_ANGLE;
  let best: number | null = null;
  for (const p of carrierHits(a, boundaries)) {
    const ang = angleOf(sub(p, a.center));
    const gap = atEnd ? normalizeAngle(ang - a.end) : normalizeAngle(a.start - ang);
    if (gap <= eps || gap >= gapMax - eps) continue;
    if (best === null || gap < best) best = gap;
  }
  if (best === null) return null;
  return atEnd
    ? arcShape(a.center, a.r, a.start, normalizeAngle(a.end + best))
    : arcShape(a.center, a.r, normalizeAngle(a.start - best), a.end);
}

function extendPolyline(pl: PolylineShape, pick: Vec2, boundaries: readonly Shape[]): ExtendResult {
  const n = segmentCount(pl);
  if (n === 0) return { ok: false, reason: 'notExtendable' };
  const atEnd = paramOf(pl, pick) >= n / 2;
  const segIndex = atEnd ? n - 1 : 0;
  const seg = polylineSegment(pl, segIndex);
  if (!seg) return { ok: false, reason: 'noBoundary' };
  const verts = [...pl.vertices];
  const vi = atEnd ? n : 0; // index of the vertex that moves
  if (seg.kind === 'line') {
    const p = extendLineEnd(seg, atEnd, boundaries);
    if (!p) return { ok: false, reason: 'noBoundary' };
    verts[vi] = { ...verts[vi]!, x: p.x, y: p.y };
    return { ok: true, shape: polylineShape(verts, false) };
  }
  // Arc segment: extend in the direction of travel at that end.
  const v1 = pl.vertices[segIndex]!;
  const ba = bulgeToArc(vertexPoint(v1), vertexPoint(pl.vertices[segIndex + 1]!), v1.bulge)!;
  // The polyline end corresponds to the CCW arc's end unless the segment runs clockwise.
  const extendCcwEnd = atEnd !== ba.reversed;
  const arc = extendArcEnd(ba.arc, extendCcwEnd, boundaries);
  if (!arc) return { ok: false, reason: 'noBoundary' };
  const moved = pointOnCircle(arc.center, arc.r, extendCcwEnd ? arc.end : arc.start);
  verts[vi] = { ...verts[vi]!, x: moved.x, y: moved.y };
  verts[segIndex] = { ...verts[segIndex]!, bulge: bulgeFromSweep(arcSweep(arc), !ba.reversed) };
  return { ok: true, shape: polylineShape(verts, false) };
}

/**
 * Extends the end of target nearest to the pick point to the nearest boundary.
 * Closed shapes (circles, closed polylines) cannot be extended.
 */
export function extendShape(target: Shape, boundaries: readonly Shape[], pick: Vec2): ExtendResult {
  if (paramRange(target).cyclic) return { ok: false, reason: 'notExtendable' };
  switch (target.kind) {
    case 'line': {
      const atEnd = distance(pick, target.p2) < distance(pick, target.p1);
      const p = extendLineEnd(target, atEnd, boundaries);
      if (!p) return { ok: false, reason: 'noBoundary' };
      return { ok: true, shape: atEnd ? lineShape(target.p1, p) : lineShape(p, target.p2) };
    }
    case 'arc': {
      const atEnd = paramOf(target, pick) >= 0.5;
      const a = extendArcEnd(target, atEnd, boundaries);
      return a ? { ok: true, shape: a } : { ok: false, reason: 'noBoundary' };
    }
    case 'polyline':
      return extendPolyline(target, pick, boundaries);
    case 'circle':
      return { ok: false, reason: 'notExtendable' };
  }
}
