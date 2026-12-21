import { angleOf, ccwSweep, isAngleInCcwRange, normalizeAngle } from './angle';
import { arcSweep } from './arc';
import { bulgeFromSweep } from './bulge';
import { footOnLine } from './closest';
import { cleanVertices, paramOf } from './curve';
import { intersectCarriers, lineLineIntersection } from './intersect';
import { segmentCount, vertexPoint } from './polyline';
import {
  arcShape,
  circleShape,
  lineShape,
  polylineShape,
  type ArcShape,
  type LineShape,
  type PolyVertex,
  type PolylineShape,
  type Primitive,
} from './shapes';
import { EPS_ANGLE, EPS_DIR, EPS_LEN, EPS_POINT } from './tolerance';
import { add, cross, distance, dot, normalize, scale, sub, type Vec2 } from './vec';

export type FilletFailure = 'collinear' | 'radiusTooLarge' | 'noSolution';

export type FilletResult =
  | {
      readonly ok: true;
      /** First object after trimming/extending. */
      readonly first: Primitive;
      readonly second: Primitive;
      /** Fillet arc; null for R0 (sharp corner). */
      readonly arc: ArcShape | null;
    }
  | { readonly ok: false; readonly reason: FilletFailure };

/** CCW arc around c through a and b, choosing the minor arc (sweep ≤ π). */
function minorArc(c: Vec2, r: number, a: Vec2, b: Vec2): ArcShape {
  const aa = angleOf(sub(a, c));
  const ab = angleOf(sub(b, c));
  return ccwSweep(aa, ab) <= Math.PI ? arcShape(c, r, aa, ab) : arcShape(c, r, ab, aa);
}

/** Keeps the part of line l from point t towards its endpoint farther along unit direction u. */
function keepLineFrom(l: LineShape, t: Vec2, u: Vec2): LineShape {
  const far = dot(sub(l.p2, l.p1), u) >= 0 ? l.p2 : l.p1;
  return far === l.p2 ? lineShape(t, l.p2) : lineShape(l.p1, t);
}

/** Fillet of two parallel lines: a semicircle at the end of the first line nearest pick1 (AutoCAD). */
function filletParallel(l1: LineShape, pick1: Vec2, l2: LineShape): FilletResult {
  const foot = footOnLine(l1.p1, l2.p1, l2.p2);
  const h = distance(l1.p1, foot);
  if (h < EPS_POINT) return { ok: false, reason: 'collinear' };
  const n = scale(sub(foot, l1.p1), 1 / h); // unit normal from line 1 towards line 2
  const end1 = distance(pick1, l1.p1) <= distance(pick1, l1.p2) ? l1.p1 : l1.p2;
  const other1 = end1 === l1.p1 ? l1.p2 : l1.p1;
  const out = normalize(sub(end1, other1));
  if (!out) return { ok: false, reason: 'noSolution' };
  const f2 = add(end1, scale(n, h));
  const c = add(end1, scale(n, h / 2));
  // Line 2 keeps its end lying away from the arc and gets its other end moved to f2.
  const keep2 = dot(sub(l2.p1, l2.p2), out) <= 0 ? l2.p1 : l2.p2;
  const second = keep2 === l2.p1 ? lineShape(l2.p1, f2) : lineShape(f2, l2.p2);
  const aE = angleOf(sub(end1, c));
  const aF = angleOf(sub(f2, c));
  const arc = isAngleInCcwRange(angleOf(out), aE, aF) ? arcShape(c, h / 2, aE, aF) : arcShape(c, h / 2, aF, aE);
  return { ok: true, first: l1, second, arc };
}

/**
 * Fillet of two lines with radius r ≥ 0. The picks choose which side of the intersection is kept
 * on each line. R0 trims/extends both lines to a sharp corner. Parallel lines get a semicircle
 * (the radius is ignored, as in AutoCAD); collinear lines fail.
 */
export function filletLines(l1: LineShape, pick1: Vec2, l2: LineShape, pick2: Vec2, r: number): FilletResult {
  const d1 = normalize(sub(l1.p2, l1.p1));
  const d2 = normalize(sub(l2.p2, l2.p1));
  if (!d1 || !d2) return { ok: false, reason: 'noSolution' };
  const hit = lineLineIntersection(l1.p1, l1.p2, l2.p1, l2.p2);
  if (!hit) return filletParallel(l1, pick1, l2);
  const x = hit.p;
  const side = (d: Vec2, l: LineShape, pick: Vec2): Vec2 => {
    const s = dot(sub(footOnLine(pick, l.p1, l.p2), x), d);
    if (Math.abs(s) > EPS_POINT) return s > 0 ? d : scale(d, -1);
    // Pick exactly at the intersection: keep the longer part.
    return dot(sub(l.p2, x), d) >= -dot(sub(l.p1, x), d) ? d : scale(d, -1);
  };
  const u1 = side(d1, l1, pick1);
  const u2 = side(d2, l2, pick2);
  const farParam = (l: LineShape, u: Vec2) => Math.max(dot(sub(l.p1, x), u), dot(sub(l.p2, x), u));
  if (r <= 0) {
    if (farParam(l1, u1) <= EPS_POINT || farParam(l2, u2) <= EPS_POINT) return { ok: false, reason: 'noSolution' };
    return { ok: true, first: keepLineFrom(l1, x, u1), second: keepLineFrom(l2, x, u2), arc: null };
  }
  const cosT = Math.max(-1, Math.min(1, dot(u1, u2)));
  const theta = Math.acos(cosT); // angle between the kept rays
  if (theta < EPS_ANGLE || Math.PI - theta < EPS_ANGLE) return { ok: false, reason: 'collinear' };
  const t = r / Math.tan(theta / 2);
  if (t > farParam(l1, u1) + EPS_POINT || t > farParam(l2, u2) + EPS_POINT) return { ok: false, reason: 'radiusTooLarge' };
  const t1 = add(x, scale(u1, t));
  const t2 = add(x, scale(u2, t));
  const bis = normalize(add(u1, u2))!;
  const c = add(x, scale(bis, r / Math.sin(theta / 2)));
  return { ok: true, first: keepLineFrom(l1, t1, u1), second: keepLineFrom(l2, t2, u2), arc: minorArc(c, r, t1, t2) };
}

/** Foot of the perpendicular from c onto the carrier of p (for arcs: radial point on the circle). */
function tangentPoint(p: Primitive, c: Vec2): Vec2 | null {
  if (p.kind === 'line') return footOnLine(c, p.p1, p.p2);
  const u = normalize(sub(c, p.center));
  return u ? add(p.center, scale(u, p.r)) : null;
}

/** Offset carriers of a primitive at distance r on both sides. */
function offsetCarriers(p: Primitive, r: number): Primitive[] {
  if (p.kind === 'line') {
    const u = normalize(sub(p.p2, p.p1));
    if (!u) return [];
    const n = { x: -u.y, y: u.x };
    return [-1, 1].map((s) => lineShape(add(p.p1, scale(n, s * r)), add(p.p2, scale(n, s * r))));
  }
  const out: Primitive[] = [circleShape(p.center, p.r + r)];
  if (p.r - r > EPS_POINT) out.push(circleShape(p.center, p.r - r));
  return out;
}

/**
 * Trims or extends a line/arc so that it ends at point t (on its carrier), keeping the side of t
 * where pick lies.
 */
export function trimOrExtendTo(p: Primitive, t: Vec2, pick: Vec2): Primitive | null {
  if (p.kind === 'line') {
    const d = sub(p.p2, p.p1);
    const dd = dot(d, d);
    if (dd < EPS_LEN * EPS_LEN) return null;
    const tt = dot(sub(t, p.p1), d) / dd;
    const tp = dot(sub(pick, p.p1), d) / dd;
    const e = EPS_POINT / Math.sqrt(dd);
    if (tp >= tt) return tt >= 1 - e ? null : lineShape(t, p.p2);
    return tt <= e ? null : lineShape(p.p1, t);
  }
  if (p.kind === 'circle') return null;
  const at = angleOf(sub(t, p.center));
  const sweep = arcSweep(p);
  if (isAngleInCcwRange(at, p.start, p.end)) {
    const ft = normalizeAngle(at - p.start) / sweep;
    const fp = paramOf(p, pick);
    const res = fp >= ft ? arcShape(p.center, p.r, at, p.end) : arcShape(p.center, p.r, p.start, at);
    return arcSweep(res) * p.r > EPS_POINT && arcSweep(res) < sweep + EPS_ANGLE ? res : null;
  }
  // t lies in the gap: extend the nearer end.
  const gapEnd = normalizeAngle(at - p.end);
  const gapStart = normalizeAngle(p.start - at);
  return gapEnd <= gapStart ? arcShape(p.center, p.r, p.start, at) : arcShape(p.center, p.r, at, p.end);
}

/**
 * Generic fillet of two primitives (line/arc in any combination) with radius r ≥ 0. The candidate
 * whose tangent points lie nearest to the picks wins. Circles are not supported (null result).
 */
export function filletPrimitives(a: Primitive, pickA: Vec2, b: Primitive, pickB: Vec2, r: number): FilletResult {
  if (a.kind === 'line' && b.kind === 'line') return filletLines(a, pickA, b, pickB, r);
  if (a.kind === 'circle' || b.kind === 'circle') return { ok: false, reason: 'noSolution' };
  if (r <= 0) {
    const hits = intersectCarriers(a, b);
    let best: Vec2 | null = null;
    const score = (p: Vec2) => distance(p, pickA) + distance(p, pickB);
    for (const h of hits) if (!best || score(h) < score(best)) best = h;
    if (!best) return { ok: false, reason: 'noSolution' };
    const first = trimOrExtendTo(a, best, pickA);
    const second = trimOrExtendTo(b, best, pickB);
    if (!first || !second) return { ok: false, reason: 'noSolution' };
    return { ok: true, first, second, arc: null };
  }
  let best: { c: Vec2; ta: Vec2; tb: Vec2; score: number } | null = null;
  for (const oa of offsetCarriers(a, r)) {
    for (const ob of offsetCarriers(b, r)) {
      for (const c of intersectCarriers(oa, ob)) {
        const ta = tangentPoint(a, c);
        const tb = tangentPoint(b, c);
        if (!ta || !tb) continue;
        const score = distance(ta, pickA) + distance(tb, pickB);
        if (!best || score < best.score) best = { c, ta, tb, score };
      }
    }
  }
  if (!best) return { ok: false, reason: 'radiusTooLarge' };
  const first = trimOrExtendTo(a, best.ta, pickA);
  const second = trimOrExtendTo(b, best.tb, pickB);
  if (!first || !second) return { ok: false, reason: 'radiusTooLarge' };
  return { ok: true, first, second, arc: minorArc(best.c, r, best.ta, best.tb) };
}

/** Unit tangent of polyline segment a→b with the given bulge, at its start (end = false) or end. */
function segmentTangent(a: PolyVertex, b: PolyVertex, end: boolean): Vec2 | null {
  const chord = normalize(sub(vertexPoint(b), vertexPoint(a)));
  if (!chord) return null;
  const half = (end ? 2 : -2) * Math.atan(a.bulge); // ±sweep/2, sweep = 4·atan(bulge)
  const c = Math.cos(half);
  const s = Math.sin(half);
  return { x: chord.x * c - chord.y * s, y: chord.x * s + chord.y * c };
}

/** True when the polyline continues through vertex i without a kink (tangent join). */
function isSmoothJoin(vs: readonly PolyVertex[], prevI: number, i: number, nextI: number): boolean {
  const tin = segmentTangent(vs[prevI]!, vs[i]!, true);
  const tout = segmentTangent(vs[i]!, vs[nextI]!, false);
  return !!tin && !!tout && dot(tin, tout) > 0 && Math.abs(cross(tin, tout)) < EPS_DIR;
}

export interface PolylineFilletResult {
  readonly shape: PolylineShape;
  /** Number of corners rounded. */
  readonly filleted: number;
  /** Corners skipped: a kink next to an arc segment, or segments too short for the radius. Tangent joins (already rounded corners) are not counted. */
  readonly skipped: number;
}

/**
 * Rounds polyline corners between two straight segments with radius r (> 0). indices selects the
 * vertices (default: all corners). Each corner needs tangent length r·tan(α/2) (α = turn angle)
 * on both adjacent segments, shared with the neighbouring corner.
 */
export function filletPolylineVertices(pl: PolylineShape, r: number, indices?: readonly number[]): PolylineFilletResult {
  const vs = pl.vertices;
  const nv = vs.length;
  const nseg = segmentCount(pl);
  if (r <= 0 || nseg < 2) return { shape: pl, filleted: 0, skipped: 0 };
  const candidates = indices ?? vs.map((_, i) => i);
  const isCorner = (i: number) => pl.closed || (i > 0 && i < nv - 1);
  const wanted = new Set(candidates.filter(isCorner));
  // Tangent length accepted for each vertex.
  const tlen = new Array<number>(nv).fill(0);
  const turn = new Array<number>(nv).fill(0);
  let skipped = 0;
  const segLen = (i: number) => distance(vertexPoint(vs[i]!), vertexPoint(vs[(i + 1) % nv]!));
  for (let i = 0; i < nv; i++) {
    if (!wanted.has(i)) continue;
    const prevI = (i - 1 + nv) % nv;
    const nextI = (i + 1) % nv;
    const vPrev = vs[prevI]!;
    const v = vs[i]!;
    if (vPrev.bulge !== 0 || v.bulge !== 0) {
      // A tangent line–arc (or arc–arc) join is smooth – e.g. an already rounded corner – not a corner.
      if (!isSmoothJoin(vs, prevI, i, nextI)) skipped++;
      continue;
    }
    const uin = normalize(sub(vertexPoint(v), vertexPoint(vPrev)));
    const uout = normalize(sub(vertexPoint(vs[nextI]!), vertexPoint(v)));
    if (!uin || !uout) {
      skipped++;
      continue;
    }
    const alpha = Math.atan2(cross(uin, uout), dot(uin, uout)); // signed turn angle
    if (Math.abs(alpha) < EPS_ANGLE) continue; // straight through: nothing to round
    if (Math.PI - Math.abs(alpha) < EPS_ANGLE) {
      skipped++;
      continue;
    }
    const t = r * Math.tan(Math.abs(alpha) / 2);
    const lin = segLen(prevI) - tlen[prevI]!;
    const lout = segLen(i);
    if (t > lin + EPS_POINT || t > lout + EPS_POINT) {
      skipped++;
      continue;
    }
    tlen[i] = t;
    turn[i] = alpha;
  }
  // A closed polyline's first corner shares its incoming segment with the last corner.
  if (pl.closed && tlen[0]! > 0 && tlen[nv - 1]! > 0 && tlen[0]! + tlen[nv - 1]! > segLen(nv - 1) + EPS_POINT) {
    tlen[nv - 1] = 0;
    skipped++;
  }
  const out: PolyVertex[] = [];
  let filleted = 0;
  for (let i = 0; i < nv; i++) {
    const v = vs[i]!;
    const t = tlen[i]!;
    if (t <= 0) {
      out.push(v);
      continue;
    }
    const p = vertexPoint(v);
    const uin = normalize(sub(p, vertexPoint(vs[(i - 1 + nv) % nv]!)))!;
    const uout = normalize(sub(vertexPoint(vs[(i + 1) % nv]!), p))!;
    const a = turn[i]!;
    const tin = sub(p, scale(uin, t));
    const tout = add(p, scale(uout, t));
    out.push({ x: tin.x, y: tin.y, bulge: bulgeFromSweep(Math.abs(a), a > 0) });
    out.push({ x: tout.x, y: tout.y, bulge: v.bulge });
    filleted++;
  }
  return { shape: polylineShape(cleanVertices(out, pl.closed), pl.closed), filleted, skipped };
}
