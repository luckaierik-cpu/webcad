import { ccwSweep, isAngleInCcwRange, TAU } from './angle';
import { pointOnCircle } from './arc';
import { bboxExpand, bboxOfPrimitive, bboxOfShape, type BBox } from './bbox';
import { chainShapes, chainToPolyline, shapeLength, type Chain } from './chain';
import { shapeEnds } from './curve';
import { dedupePoints, intersectPrimitives } from './intersect';
import type { ContourShape } from './contour';
import type { Mark } from './mark';
import { primitivesOf } from './primitives';
import type { Primitive, Shape } from './shapes';
import { EPS_POINT, MAX_GAP } from './tolerance';
import { sameCurve } from './trace';
import { distance, dot, lerp, midpoint, normalize, perp, sub, type Vec2 } from './vec';

export interface Problem extends Mark {
  /** Size of a gap (mm). */
  readonly size?: number;
}

export interface CheckResult {
  readonly problems: readonly Problem[];
  readonly contours: readonly ContourShape[];
  /** Number of chains that do not close. */
  readonly open: number;
}

/** Middle of the part where two primitives lie on each other; null when they do not. */
export function overlapPoint(a: Primitive, b: Primitive, tol: number = EPS_POINT): Vec2 | null {
  if (a.kind === 'line') {
    if (b.kind !== 'line') return null;
    const len = distance(a.p1, a.p2);
    const dir = normalize(sub(a.p2, a.p1));
    if (!dir) return null;
    const along = (p: Vec2) => dot(sub(p, a.p1), dir);
    const [s, e] = [along(b.p1), along(b.p2)];
    const [from, to] = [Math.max(0, Math.min(s, e)), Math.min(len, Math.max(s, e))];
    if (to - from <= tol) return null;
    // Distance of b from the line a at both ends of the common part.
    const off = (p: Vec2) => dot(sub(p, a.p1), perp(dir));
    const at = (u: number) => Math.abs(off(lerp(b.p1, b.p2, (u - s) / (e - s))));
    return at(from) <= tol && at(to) <= tol ? lerp(a.p1, a.p2, (from + to) / 2 / len) : null;
  }
  if (b.kind === 'line' || distance(a.center, b.center) > tol || Math.abs(a.r - b.r) > tol) return null;
  // Between two neighbouring ends the arcs either overlap or not: test the middle of each part.
  const origin = a.kind === 'arc' ? a.start : b.kind === 'arc' ? b.start : 0;
  const cuts = [a, b].flatMap((p) => (p.kind === 'arc' ? [p.start, p.end] : [])).map((x) => ccwSweep(origin, x) % TAU);
  const sorted = [0, ...cuts, TAU].sort((x, y) => x - y);
  const covers = (p: Primitive, x: number) => p.kind === 'circle' || (p.kind === 'arc' && isAngleInCcwRange(x, p.start, p.end));
  for (let i = 0; i + 1 < sorted.length; i++) {
    if ((sorted[i + 1]! - sorted[i]!) * a.r <= tol) continue;
    const mid = origin + (sorted[i]! + sorted[i + 1]!) / 2;
    if (covers(a, mid) && covers(b, mid)) return pointOnCircle(a.center, a.r, mid);
  }
  return null;
}

/** One segment of a chain, with its place in it. */
interface Piece {
  readonly prim: Primitive;
  readonly box: BBox;
  readonly chain: number;
  readonly pos: number;
}

/** Calls visit for every pair of pieces whose boxes meet. */
function forNearPairs(pieces: readonly Piece[], visit: (a: Piece, b: Piece) => void): void {
  const sorted = [...pieces].sort((a, b) => a.box.minX - b.box.minX);
  sorted.forEach((a, i) => {
    for (let j = i + 1; j < sorted.length && sorted[j]!.box.minX <= a.box.maxX; j++) {
      const b = sorted[j]!;
      if (a.box.minY <= b.box.maxY && b.box.minY <= a.box.maxY) visit(a, b);
    }
  });
}

/** Ends of the open chains, paired into gaps when another end is close, otherwise loose. */
function looseEnds(shapes: readonly Shape[], open: readonly Chain[], isBranch: (p: Vec2) => boolean, tol: number): Problem[] {
  const ends = open.flatMap((c, chain): { p: Vec2; chain: number }[] => {
    const [first, last] = [c.links[0]!, c.links[c.links.length - 1]!];
    const a = shapeEnds(shapes[first.index]!);
    const b = shapeEnds(shapes[last.index]!);
    return a && b ? [{ p: a[first.reversed ? 1 : 0], chain }, { p: b[last.reversed ? 0 : 1], chain }] : [];
  });
  const free = ends.filter((e) => !isBranch(e.p));
  const lengths = open.map((c) => c.links.reduce((sum, l) => sum + shapeLength(shapes[l.index]!), 0));
  const limit = Math.max(MAX_GAP, tol);
  const byX = free.map((_, i) => i).sort((i, j) => free[i]!.p.x - free[j]!.p.x);
  const pairs: { i: number; j: number; d: number }[] = [];
  byX.forEach((i, k) => {
    for (let m = k + 1; m < byX.length && free[byX[m]!]!.p.x - free[i]!.p.x <= limit; m++) {
      const j = byX[m]!;
      const d = distance(free[i]!.p, free[j]!.p);
      // The two ends of one short piece are not a gap.
      const samePiece = free[i]!.chain === free[j]!.chain && lengths[free[i]!.chain]! <= 2 * d;
      if (d <= limit && !samePiece) pairs.push({ i, j, d });
    }
  });
  const paired = new Set<number>();
  const out: Problem[] = [];
  for (const { i, j, d } of pairs.sort((a, b) => a.d - b.d)) {
    if (paired.has(i) || paired.has(j)) continue;
    paired.add(i).add(j);
    out.push({ kind: 'gap', point: midpoint(free[i]!.p, free[j]!.p), size: d });
  }
  free.forEach((e, i) => {
    if (!paired.has(i)) out.push({ kind: 'end', point: e.p });
  });
  return out;
}

/**
 * Looks for what keeps the shapes from being clean closed contours: gaps larger than tol, loose ends,
 * branches, curves lying on each other, and crossings or touches of a contour with itself or with
 * another closed one. Crossings with open chains (e.g. center lines) are not reported.
 */
export function checkContours(shapes: readonly Shape[], tol: number = EPS_POINT): CheckResult {
  const gap = Math.max(tol, EPS_POINT);
  const overlaps: Vec2[] = [];
  const middle = (s: Shape): Vec2 => overlapPoint(primitivesOf(s)[0]!, primitivesOf(s)[0]!) ?? shapeEnds(s)?.[0] ?? { x: 0, y: 0 };
  // Copies are reported once and left out, or every one of their ends would be a branch.
  const unique: Shape[] = [];
  /** Shapes by the corner of their box, in cells of 1 mm: copies are in the same or the next cell. */
  const byBox = new Map<string, Shape[]>();
  for (const s of shapes) {
    const prims = primitivesOf(s);
    if (!prims.length) continue;
    const { minX, minY } = bboxOfShape(s);
    const cell = (dx: number, dy: number) => `${Math.floor(minX) + dx},${Math.floor(minY) + dy}`;
    const key = cell(0, 0);
    const near = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => byBox.get(cell(dx, dy)) ?? []));
    if (near.some((o) => sameCurve(o, s))) {
      overlaps.push(middle(s));
      continue;
    }
    unique.push(s);
    const list = byBox.get(key);
    if (list) list.push(s);
    else byBox.set(key, [s]);
  }

  const { chains, branches } = chainShapes(unique, tol);
  // Gaps within the tolerance are closed here, so joints are exact.
  const isBranch = (p: Vec2) => branches.some((b) => distance(b, p) <= 2 * gap + EPS_POINT);
  const curves = chains.map((c): ContourShape => {
    const only = unique[c.links[0]!.index]!;
    return only.kind === 'circle' ? only : chainToPolyline(unique, c);
  });
  const pieces = curves.flatMap((s, chain) =>
    primitivesOf(s).map((prim, pos): Piece => ({ prim, box: bboxExpand(bboxOfPrimitive(prim), EPS_POINT), chain, pos })),
  );
  const counts = curves.map((s) => primitivesOf(s).length);
  const crossings: Vec2[] = [];
  forNearPairs(pieces, (a, b) => {
    const on = overlapPoint(a.prim, b.prim);
    if (on) {
      overlaps.push(on);
      return;
    }
    const same = a.chain === b.chain;
    const closed = (p: Piece) => chains[p.chain]!.closed;
    if (!same && !(closed(a) && closed(b))) return;
    let hits = intersectPrimitives(a.prim, b.prim);
    const step = Math.abs(a.pos - b.pos);
    if (same && (step === 1 || (closed(a) && step === counts[a.chain]! - 1))) {
      // Neighbours meet at their joint; tangent ones are within EPS_POINT of each other further along.
      const r = Math.max(...[a.prim, b.prim].map((p) => (p.kind === 'line' ? 0 : p.r)));
      const zone = Math.sqrt(8 * r * EPS_POINT) + 2 * EPS_POINT;
      const [ea, eb] = [shapeEnds(a.prim), shapeEnds(b.prim)];
      const joints = ea && eb ? ea.filter((p) => eb.some((q) => distance(p, q) <= 2 * EPS_POINT)) : [];
      hits = hits.filter((h) => !joints.some((j) => distance(j, h) <= zone));
    }
    crossings.push(...hits);
  });

  const problems: Problem[] = [
    ...looseEnds(unique, chains.filter((c) => !c.closed), isBranch, gap),
    ...branches.map((point): Problem => ({ kind: 'branch', point })),
    ...dedupePoints(crossings.filter((p) => !isBranch(p)), gap).map((point): Problem => ({ kind: 'crossing', point })),
    ...dedupePoints(overlaps, gap).map((point): Problem => ({ kind: 'overlap', point })),
  ];
  return { problems, contours: curves.filter((_, i) => chains[i]!.closed), open: chains.filter((c) => !c.closed).length };
}
