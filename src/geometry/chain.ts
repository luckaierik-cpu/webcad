import { arcEndPoint, arcLength, arcMidPoint, arcStartPoint, arcSweep } from './arc';
import { bulgeFromSweep } from './bulge';
import { polyVertex, vertexPoint } from './polyline';
import { primitivesOf } from './primitives';
import { polylineShape, type PolyVertex, type PolylineShape, type Shape } from './shapes';
import { EPS_LEN, EPS_POINT } from './tolerance';
import { distance, midpoint, vec, type Vec2 } from './vec';

/** One shape of a chain; reversed = traversed from its end to its start. */
export interface ChainLink {
  /** Index into the input array. */
  readonly index: number;
  readonly reversed: boolean;
}

export interface Chain {
  readonly links: readonly ChainLink[];
  /** The end of the last link meets the start of the first one. */
  readonly closed: boolean;
}

export interface ChainResult {
  /** Every input shape is in exactly one chain. Ordered by their lowest shape index. */
  readonly chains: readonly Chain[];
  /** Points where three or more ends meet. Chains stop there: the way on is ambiguous. */
  readonly branches: readonly Vec2[];
}

/** Arcs with a larger sweep are split in two: their bulge grows without limit towards 360°. */
const MAX_BULGE_SWEEP = 1.5 * Math.PI;

// Shape i has two ends: number 2i is its start, 2i + 1 its end.
const otherEnd = (e: number): number => e ^ 1;
const FREE = -1;

/** Vertices along an open or closed shape; the bulge of the last vertex of an open one is unused. */
function pathOf(s: Shape): { vertices: readonly PolyVertex[]; closed: boolean } {
  switch (s.kind) {
    case 'line':
      return { vertices: [polyVertex(s.p1), polyVertex(s.p2)], closed: false };
    case 'arc': {
      const sweep = arcSweep(s);
      const [p1, p2] = [arcStartPoint(s), arcEndPoint(s)];
      if (sweep <= MAX_BULGE_SWEEP) return { vertices: [polyVertex(p1, bulgeFromSweep(sweep, true)), polyVertex(p2)], closed: false };
      const half = bulgeFromSweep(sweep / 2, true);
      return { vertices: [polyVertex(p1, half), polyVertex(arcMidPoint(s), half), polyVertex(p2)], closed: false };
    }
    case 'circle': {
      const { center: c, r } = s;
      return { vertices: [polyVertex(vec(c.x + r, c.y), 1), polyVertex(vec(c.x - r, c.y), 1)], closed: true };
    }
    case 'polyline':
      return s;
  }
}

/** Length of the curve (mm). */
export const shapeLength = (s: Shape): number =>
  primitivesOf(s).reduce(
    (sum, p) => sum + (p.kind === 'line' ? distance(p.p1, p.p2) : p.kind === 'arc' ? arcLength(p) : 2 * Math.PI * p.r),
    0,
  );

/** For each point the other points within tol, found through a grid (no quadratic search). */
function neighbours(points: readonly (Vec2 | null)[], tol: number): number[][] {
  const cells = new Map<string, number[]>();
  const cell = (v: number) => Math.floor(v / tol);
  points.forEach((p, i) => {
    if (!p) return;
    const key = `${cell(p.x)},${cell(p.y)}`;
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  });
  return points.map((p, i) => {
    const out: number[] = [];
    if (!p) return out;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of cells.get(`${cell(p.x) + dx},${cell(p.y) + dy}`) ?? []) {
          if (j !== i && distance(p, points[j]!) <= tol + EPS_LEN) out.push(j);
        }
      }
    }
    return out;
  });
}

/** Follows the joints (mate[e] = the end joined to e) and lists the chains. */
function followJoints(count: number, isClosed: (i: number) => boolean, mate: readonly number[]): Chain[] {
  const used = new Array<boolean>(count).fill(false);
  const chains: Chain[] = [];
  for (let i = 0; i < count; i++) {
    if (used[i]) continue;
    if (isClosed(i)) {
      used[i] = true;
      chains.push({ links: [{ index: i, reversed: false }], closed: true });
      continue;
    }
    // Walk back from the start of shape i to the beginning of its chain (or around the loop).
    let first = 2 * i;
    let closed = false;
    while (mate[first] !== FREE) {
      const prev = otherEnd(mate[first]!);
      if (prev === 2 * i) {
        closed = true;
        first = prev;
        break;
      }
      first = prev;
    }
    const links: ChainLink[] = [];
    for (let e = first; e !== FREE && !used[e >> 1]; e = mate[otherEnd(e)]!) {
      used[e >> 1] = true;
      links.push({ index: e >> 1, reversed: (e & 1) === 1 });
    }
    chains.push({ links, closed });
  }
  return chains;
}

/** Joins each group of ends into one representative point (branches are reported once). */
function groupPoints(groups: readonly (readonly number[])[], points: readonly (Vec2 | null)[]): Vec2[] {
  const parent = new Map<number, number>();
  const root = (e: number): number => {
    let r = e;
    while (parent.get(r) !== undefined && parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const g of groups) {
    for (const e of g) {
      if (!parent.has(e)) parent.set(e, e);
      const [a, b] = [root(g[0]!), root(e)];
      if (a !== b) parent.set(Math.max(a, b), Math.min(a, b));
    }
  }
  return [...parent.keys()].filter((e) => root(e) === e).sort((a, b) => a - b).map((e) => points[e]!);
}

/**
 * Orders shapes into chains by their end points, in any input order and orientation. Two ends are
 * joined when their distance is at most tol (never less than EPS_POINT) and no third end is near;
 * otherwise the point is a branch. Only ends are joined: crossings and T-touches on a segment are not.
 * Circles and closed polylines are closed chains of their own. The lowest-index shape of a chain
 * keeps its direction.
 */
export function chainShapes(shapes: readonly Shape[], tol: number = EPS_POINT): ChainResult {
  const gap = tol > EPS_POINT ? tol : EPS_POINT;
  const isClosed = (i: number): boolean => pathOf(shapes[i]!).closed;
  const points: (Vec2 | null)[] = shapes.flatMap((s) => {
    const { vertices, closed } = pathOf(s);
    const [a, b] = [vertices[0], vertices[vertices.length - 1]];
    return closed || !a || !b ? [null, null] : [vertexPoint(a), vertexPoint(b)];
  });
  const lengths = shapes.map(shapeLength);
  const mate = points.map(() => FREE);
  const branchGroups: number[][] = [];
  const isBranch = new Set<number>();

  /** Joins free ends that have only each other as candidates; everything else becomes a branch. */
  const connect = (candidates: readonly (readonly number[])[]): void => {
    const pairs: [number, number][] = [];
    const found: number[][] = [];
    candidates.forEach((c, e) => {
      if (!c.length) return;
      const m = c[0]!;
      if (c.length === 1 && mate[m] === FREE && !isBranch.has(m) && candidates[m]!.length === 1 && candidates[m]![0] === e) {
        if (e < m) pairs.push([e, m]);
      } else found.push([e, ...c, ...c.map((x) => mate[x]!).filter((x) => x !== FREE)]);
    });
    for (const [a, b] of pairs) {
      mate[a] = b;
      mate[b] = a;
    }
    for (const g of found) {
      branchGroups.push(g);
      for (const e of g) {
        isBranch.add(e);
        const m = mate[e]!;
        if (m !== FREE) mate[m] = FREE;
        mate[e] = FREE;
      }
    }
  };

  /** Chain number and distance along the chain for every end. */
  const locate = (): { chain: number; pos: number }[] => {
    const at = points.map(() => ({ chain: FREE, pos: 0 }));
    followJoints(shapes.length, isClosed, mate).forEach((c, chain) => {
      let pos = 0;
      for (const l of c.links) {
        const entry = 2 * l.index + (l.reversed ? 1 : 0);
        at[entry] = { chain, pos };
        pos += lengths[l.index]!;
        at[otherEnd(entry)] = { chain, pos };
      }
    });
    return at;
  };

  /**
   * Candidates of the free ends within the distance d. Pieces shorter than d have both ends near, so
   * ends that are only a short way along the same chain do not count, and of the two ends of a short
   * chain only the closer one does.
   */
  const candidatesWithin = (d: number): number[][] => {
    const near = neighbours(points, d);
    const at = locate();
    const sameSpot = (a: number, b: number) =>
      a !== b && at[a]!.chain === at[b]!.chain && Math.abs(at[a]!.pos - at[b]!.pos) <= 2 * d;
    const isFree = (e: number) => mate[e] === FREE && !isBranch.has(e);
    const dist = (a: number, b: number) => distance(points[a]!, points[b]!);
    const closer = (a: number, b: number, to: number) => dist(a, to) < dist(b, to) || (dist(a, to) === dist(b, to) && a < b);
    return near.map((list, e) => {
      if (!isFree(e)) return [];
      return list.filter(
        (c) =>
          !sameSpot(c, e) &&
          !list.some((o) => sameSpot(o, c) && isFree(o) && (!isFree(c) || closer(o, c, e))) &&
          !near[c]!.some((o) => sameSpot(o, e) && isFree(o) && closer(o, e, c)),
      );
    });
  };

  // Identical points first, so that short segments with exact joints survive a larger tolerance.
  connect(candidatesWithin(EPS_POINT));
  if (gap > EPS_POINT) connect(candidatesWithin(gap));

  const chains = followJoints(shapes.length, isClosed, mate).flatMap((c): Chain[] => {
    // Two lines joined at both ends lie on each other: duplicates, not a loop.
    const duplicate = c.closed && c.links.length === 2 && c.links.every((l) => shapes[l.index]!.kind === 'line');
    return duplicate ? c.links.map((l) => ({ links: [{ index: l.index, reversed: false }], closed: false })) : [c];
  });
  return { chains, branches: groupPoints(branchGroups, points) };
}

/** Same path in the opposite direction (each bulge belongs to the segment after its vertex). */
const reversePath = (v: readonly PolyVertex[]): PolyVertex[] =>
  v.map((_, i) => {
    const n = v.length - 1 - i;
    return polyVertex(vertexPoint(v[n]!), n > 0 ? 0 - v[n - 1]!.bulge : 0);
  });

/** Common vertex of two joined ends: the middle of the gap, or the first point when there is none. */
const meet = (a: Vec2, b: Vec2): Vec2 => (distance(a, b) <= EPS_POINT ? a : midpoint(a, b));

/** One polyline along a chain returned by chainShapes for the same shapes. */
export function chainToPolyline(shapes: readonly Shape[], chain: Chain): PolylineShape {
  const only = chain.links.length === 1 ? pathOf(shapes[chain.links[0]!.index]!) : null;
  if (only?.closed) return polylineShape(only.vertices, true);
  const out: PolyVertex[] = [];
  for (const l of chain.links) {
    const { vertices } = pathOf(shapes[l.index]!);
    const path = l.reversed ? reversePath(vertices) : vertices;
    const last = out.pop();
    const first = path[0]!;
    out.push(last ? polyVertex(meet(vertexPoint(last), vertexPoint(first)), first.bulge) : first, ...path.slice(1));
  }
  const end = out[out.length - 1]!;
  if (!chain.closed) return polylineShape([...out.slice(0, -1), polyVertex(vertexPoint(end))], false);
  const start = out[0]!;
  return polylineShape([polyVertex(meet(vertexPoint(start), vertexPoint(end)), start.bulge), ...out.slice(1, -1)], true);
}
