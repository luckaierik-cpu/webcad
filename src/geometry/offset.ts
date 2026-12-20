import { angleOf, ccwSweep, normalizeAngle, TAU } from './angle';
import { bulgeFromSweep, bulgeToArc } from './bulge';
import { closestPointOnPrimitive, distanceToShape } from './closest';
import { cleanVertices, pointAt } from './curve';
import { intersectCarriers } from './intersect';
import { polylineSegment, segmentCount, vertexPoint } from './polyline';
import {
  arcShape,
  circleShape,
  lineShape,
  polylineShape,
  type PolyVertex,
  type PolylineShape,
  type Primitive,
  type Shape,
} from './shapes';
import { EPS_LEN, EPS_POINT, EPS_REL } from './tolerance';
import { add, cross, distance, dot, midpoint, normalize, perp, scale, sub, type Vec2 } from './vec';

/**
 * Offsets use a signed distance d: positive = to the left of the curve's direction of travel.
 * Lines travel p1→p2, arcs and circles CCW (left = towards the center), polylines in vertex order.
 */

/** Signed offset of a single primitive; null when an arc/circle would get radius ≤ 0. */
export function offsetPrimitive(p: Primitive, d: number): Primitive | null {
  switch (p.kind) {
    case 'line': {
      const u = normalize(sub(p.p2, p.p1));
      if (!u) return null;
      const n = scale(perp(u), d);
      return lineShape(add(p.p1, n), add(p.p2, n));
    }
    case 'circle': {
      const r = p.r - d;
      return r > EPS_POINT ? circleShape(p.center, r) : null;
    }
    case 'arc': {
      const r = p.r - d;
      return r > EPS_POINT ? arcShape(p.center, r, p.start, p.end) : null;
    }
  }
}

/** Directed segment used while offsetting polylines. */
type Seg =
  | { readonly type: 'line'; readonly a: Vec2; readonly b: Vec2 }
  | { readonly type: 'arc'; readonly c: Vec2; readonly r: number; readonly a: Vec2; readonly b: Vec2; readonly ccw: boolean };

function segsOf(pl: PolylineShape): Seg[] {
  const out: Seg[] = [];
  const n = segmentCount(pl);
  for (let i = 0; i < n; i++) {
    const v1 = pl.vertices[i]!;
    const v2 = pl.vertices[(i + 1) % pl.vertices.length]!;
    const a = vertexPoint(v1);
    const b = vertexPoint(v2);
    if (distance(a, b) < EPS_POINT) continue;
    const ba = bulgeToArc(a, b, v1.bulge);
    out.push(ba ? { type: 'arc', c: ba.arc.center, r: ba.arc.r, a, b, ccw: !ba.reversed } : { type: 'line', a, b });
  }
  return out;
}

function offsetSeg(s: Seg, d: number): Seg | null {
  if (s.type === 'line') {
    const u = normalize(sub(s.b, s.a))!;
    const n = scale(perp(u), d);
    return { type: 'line', a: add(s.a, n), b: add(s.b, n) };
  }
  // Left of travel is towards the center for CCW arcs, away from it for CW arcs.
  const r = s.ccw ? s.r - d : s.r + d;
  if (r <= EPS_POINT) return null;
  const ra = normalize(sub(s.a, s.c))!;
  const rb = normalize(sub(s.b, s.c))!;
  return { ...s, r, a: add(s.c, scale(ra, r)), b: add(s.c, scale(rb, r)) };
}

const carrier = (s: Seg): Primitive => (s.type === 'line' ? lineShape(s.a, s.b) : circleShape(s.c, s.r));

/** Included angle of an arc segment in its direction of travel. */
function segSweep(s: Extract<Seg, { type: 'arc' }>): number {
  const aa = angleOf(sub(s.a, s.c));
  const ab = angleOf(sub(s.b, s.c));
  return s.ccw ? ccwSweep(aa, ab) : ccwSweep(ab, aa);
}

/** Signed angular change (−π, π] from angle a to angle b. */
function angleDelta(a: number, b: number): number {
  const d = normalizeAngle(b - a);
  return d > Math.PI ? d - TAU : d;
}

/** Joined segment with its untrimmed reference (to detect reversal). */
interface Work {
  readonly ref: Seg;
  a: Vec2;
  b: Vec2;
}

/** True when trimming/extending kept the segment's direction and a positive length/sweep. */
function isValid(w: Work): boolean {
  const s = w.ref;
  if (s.type === 'line') {
    const dir = sub(s.b, s.a);
    const now = sub(w.b, w.a);
    return dot(now, dir) > EPS_LEN && distance(w.a, w.b) > EPS_POINT;
  }
  const sweep = segSweep(s);
  const sign = s.ccw ? 1 : -1;
  const dStart = sign * angleDelta(angleOf(sub(s.a, s.c)), angleOf(sub(w.a, s.c)));
  const dEnd = sign * angleDelta(angleOf(sub(s.b, s.c)), angleOf(sub(w.b, s.c)));
  const newSweep = sweep - dStart + dEnd;
  return newSweep * s.r > EPS_POINT && newSweep < TAU;
}

/** Corner point joining the end of p with the start of q; null when the carriers do not meet. */
function joinPoint(p: Work, q: Work): Vec2 | null {
  if (distance(p.b, q.a) < EPS_POINT) return p.b;
  const ref = midpoint(p.b, q.a);
  const hits = intersectCarriers(carrier(p.ref), carrier(q.ref));
  let best: Vec2 | null = null;
  for (const h of hits) if (!best || distance(h, ref) < distance(best, ref)) best = h;
  return best;
}

/** Output pieces of the joined chain: segments plus optional round joins (arcs around a corner). */
type Piece =
  | { readonly kind: 'seg'; readonly w: Work }
  | { readonly kind: 'round'; readonly c: Vec2; readonly a: Vec2; readonly b: Vec2; readonly ccw: boolean };

/** Direction of travel at the end of a segment. */
function endTangent(s: Seg): Vec2 {
  if (s.type === 'line') return sub(s.b, s.a);
  const t = perp(sub(s.b, s.c));
  return s.ccw ? t : scale(t, -1);
}

function buildChain(offs: Seg[], closed: boolean, corners: Vec2[]): { pieces: Piece[]; invalid: number } {
  const works: Work[] = offs.map((s) => ({ ref: s, a: s.a, b: s.b }));
  const rounds = new Map<number, Piece>();
  const n = works.length;
  const joins = closed ? n : n - 1;
  for (let j = 0; j < joins; j++) {
    const p = works[j]!;
    const q = works[(j + 1) % n]!;
    const corner = corners[j]!;
    const x = joinPoint(p, q);
    if (x) {
      p.b = x;
      q.a = x;
    } else {
      // The round join continues tangentially from p: CCW iff p's end tangent is CCW around the corner.
      const ccw = dot(perp(sub(p.b, corner)), endTangent(p.ref)) > 0;
      rounds.set(j, { kind: 'round', c: corner, a: p.b, b: q.a, ccw });
    }
  }
  const invalid = works.findIndex((w) => !isValid(w));
  const pieces: Piece[] = [];
  works.forEach((w, j) => {
    pieces.push({ kind: 'seg', w });
    const r = rounds.get(j);
    if (r) pieces.push(r);
  });
  return { pieces, invalid };
}

function piecesToPolyline(pieces: Piece[], closed: boolean): PolylineShape {
  const verts: PolyVertex[] = [];
  for (const pc of pieces) {
    if (pc.kind === 'round') {
      const { ccw } = pc;
      const a1 = angleOf(sub(pc.a, pc.c));
      const a2 = angleOf(sub(pc.b, pc.c));
      const sweep = ccw ? ccwSweep(a1, a2) : ccwSweep(a2, a1);
      verts.push({ x: pc.a.x, y: pc.a.y, bulge: bulgeFromSweep(sweep, ccw) });
      continue;
    }
    const { w } = pc;
    if (w.ref.type === 'line') verts.push({ x: w.a.x, y: w.a.y, bulge: 0 });
    else {
      const ref = { ...w.ref, a: w.a, b: w.b };
      verts.push({ x: w.a.x, y: w.a.y, bulge: bulgeFromSweep(segSweep(ref), w.ref.ccw) });
    }
  }
  if (!closed) {
    const last = pieces[pieces.length - 1];
    if (last && last.kind === 'seg') verts.push({ x: last.w.b.x, y: last.w.b.y, bulge: 0 });
  }
  return polylineShape(cleanVertices(verts, closed), closed);
}

/**
 * Sanity check of a joined offset: every vertex and segment midpoint must keep distance ≥ |d| from
 * the source. A violation means the chain folded over itself (e.g. an inward offset wider than
 * the shape), which would otherwise produce inverted garbage geometry.
 */
function isTrueOffset(result: PolylineShape, source: PolylineShape, dist: number): boolean {
  const n = segmentCount(result);
  if (n === 0) return false;
  const minDist = dist - EPS_POINT - dist * EPS_REL;
  for (let k = 0; k <= 2 * n; k++) {
    if (!result.closed || k < 2 * n) {
      if (distanceToShape(pointAt(result, k / 2), source) < minDist) return false;
    }
  }
  return true;
}

/**
 * Offsets a polyline by signed distance d. Corners are joined by intersecting the neighbouring
 * offset carriers (extend/trim); where carriers do not meet, a round join is inserted. Segments
 * that collapse or reverse are removed and the chain is re-joined. Global self-intersections are
 * not resolved (see PLAN.md, risk 2): such results fail the sanity check and yield null, as does
 * a chain where nothing valid remains.
 */
export function offsetPolyline(pl: PolylineShape, d: number): PolylineShape | null {
  const segs = segsOf(pl);
  let items: { off: Seg; src: Seg }[] = [];
  for (const s of segs) {
    const off = offsetSeg(s, d);
    if (off) items.push({ off, src: s });
  }
  const closed = pl.closed;
  for (let guard = 0; guard <= segs.length; guard++) {
    if (items.length === 0 || (closed && items.length < 2)) return null;
    // Corner reference for round joins: the original vertex between neighbouring source segments.
    const corners = items.map((it, j) => {
      const next = items[(j + 1) % items.length]!;
      return distance(it.src.b, next.src.a) < EPS_POINT ? it.src.b : midpoint(it.src.b, next.src.a);
    });
    const { pieces, invalid } = buildChain(
      items.map((it) => it.off),
      closed,
      corners,
    );
    if (invalid < 0) {
      const result = piecesToPolyline(pieces, closed);
      return isTrueOffset(result, pl, Math.abs(d)) ? result : null;
    }
    items = items.filter((_, j) => j !== invalid);
  }
  return null;
}

/** Signed offset of any shape. */
export function offsetShape(s: Shape, d: number): Shape | null {
  return s.kind === 'polyline' ? offsetPolyline(s, d) : offsetPrimitive(s, d);
}

/** Signed distance of point p from the shape: |d| = distance, sign > 0 when p is on the left side. */
export function signedSideDistance(s: Shape, p: Vec2): number | null {
  let prim: Primitive | null = null;
  let ccw = true;
  if (s.kind === 'polyline') {
    let best = Infinity;
    const n = segmentCount(s);
    for (let i = 0; i < n; i++) {
      const seg = polylineSegment(s, i);
      if (!seg) continue;
      const dist = distance(p, closestPointOnPrimitive(p, seg));
      if (dist < best) {
        best = dist;
        prim = seg;
        // Arc segments with negative bulge run clockwise; line segments travel p1 → p2.
        ccw = s.vertices[i]!.bulge >= 0;
      }
    }
  } else prim = s;
  if (!prim) return null;
  if (prim.kind === 'line') {
    const u = normalize(sub(prim.p2, prim.p1));
    if (!u) return null;
    return cross(u, sub(p, prim.p1));
  }
  const dc = distance(p, prim.center);
  const inside = prim.r - dc; // > 0 inside the circle
  return ccw ? inside : -inside;
}

/** Offset at distance dist (> 0) towards the side where point side lies. */
export function offsetTowards(s: Shape, dist: number, side: Vec2): Shape | null {
  const sd = signedSideDistance(s, side);
  if (sd === null || Math.abs(sd) < EPS_LEN) return null;
  return offsetShape(s, sd > 0 ? dist : -dist);
}

/** Offset passing through point p ("Cez bod"). */
export function offsetThrough(s: Shape, p: Vec2): Shape | null {
  const sd = signedSideDistance(s, p);
  if (sd === null || Math.abs(sd) < EPS_POINT) return null;
  return offsetShape(s, sd);
}
