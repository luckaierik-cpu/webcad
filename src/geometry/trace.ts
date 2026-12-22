import type { ChainLink } from './chain';
import { shapeLength } from './chain';
import { shapeEnds } from './curve';
import { primitivesOf } from './primitives';
import type { Primitive, Shape } from './shapes';
import { EPS_POINT } from './tolerance';
import { arcEndPoint, arcStartPoint } from './arc';
import { distance, pointsEqual, type Vec2 } from './vec';

export type Trace =
  /** The end of the path met its start. */
  | { readonly type: 'closed'; readonly path: readonly ChainLink[] }
  /** More than one shape continues from `at`. */
  | { readonly type: 'branch'; readonly path: readonly ChainLink[]; readonly at: Vec2; readonly next: readonly ChainLink[] }
  /** Nothing continues from `at`; nearest = distance to the closest other end (null when there is none). */
  | { readonly type: 'open'; readonly path: readonly ChainLink[]; readonly at: Vec2; readonly nearest: number | null };

function samePrimitive(a: Primitive, b: Primitive, tol: number): boolean {
  if (a.kind === 'line') {
    if (b.kind !== 'line') return false;
    return (pointsEqual(a.p1, b.p1, tol) && pointsEqual(a.p2, b.p2, tol)) || (pointsEqual(a.p1, b.p2, tol) && pointsEqual(a.p2, b.p1, tol));
  }
  if (b.kind !== a.kind || !pointsEqual(a.center, b.center, tol) || Math.abs(a.r - b.r) > tol) return false;
  return a.kind === 'circle' || (b.kind === 'arc' && pointsEqual(arcStartPoint(a), arcStartPoint(b), tol) && pointsEqual(arcEndPoint(a), arcEndPoint(b), tol));
}

/** True when both shapes are the same curve, in either direction (one drawn over the other). */
export function sameCurve(a: Shape, b: Shape, tol: number = EPS_POINT): boolean {
  const [p, q] = [primitivesOf(a), primitivesOf(b)];
  if (!p.length || p.length !== q.length) return false;
  return p.every((x, i) => samePrimitive(x, q[i]!, tol)) || p.every((x, i) => samePrimitive(x, q[q.length - 1 - i]!, tol));
}

/**
 * Follows shapes from the end of `path` until the loop closes, more than one shape continues, or none
 * does. Ends are joined when they are at most tol apart; identical points win over near ones, and
 * closing the loop wins over going on. A shape drawn twice is taken once. After a branch, call again
 * with the chosen link appended to the returned path. Crossings and T-touches are not followed.
 */
export function traceLoop(shapes: readonly Shape[], path: readonly ChainLink[], tol: number = EPS_POINT): Trace {
  const gap = Math.max(tol, EPS_POINT);
  const ends = shapes.map(shapeEnds);
  const out = [...path];
  const first = out[0];
  if (!first) throw new Error('traceLoop needs a starting shape');
  const entry = (l: ChainLink): Vec2 | null => ends[l.index]?.[l.reversed ? 1 : 0] ?? null;
  const exit = (l: ChainLink): Vec2 | null => ends[l.index]?.[l.reversed ? 0 : 1] ?? null;
  const start = entry(first);
  if (!start) return { type: 'closed', path: out }; // a circle or a closed polyline

  const usedShapes = new Set(out.map((l) => l.index));
  let length = out.reduce((sum, l) => sum + shapeLength(shapes[l.index]!), 0);
  for (;;) {
    const at = exit(out[out.length - 1]!)!;
    // A path shorter than the gap would close onto itself.
    const canClose = (out.length > 1 || shapes[first.index]!.kind !== 'line') && length > 2 * gap;
    const near = shapes.flatMap((_, index): { link: ChainLink; d: number }[] => {
      const e = ends[index];
      if (!e || usedShapes.has(index)) return [];
      const [d0, d1] = [distance(at, e[0]), distance(at, e[1])];
      return [d0 <= d1 ? { link: { index, reversed: false }, d: d0 } : { link: { index, reversed: true }, d: d1 }];
    });
    const toStart = canClose ? distance(at, start) : Infinity;
    let next: ChainLink[] = [];
    for (const within of gap > EPS_POINT ? [EPS_POINT, gap] : [gap]) {
      if (toStart <= within) return { type: 'closed', path: out };
      next = near.filter((n) => n.d <= within).map((n) => n.link);
      // Copies of the path or of each other are not another way on.
      next = next.filter(
        (n, i) =>
          !out.some((l) => sameCurve(shapes[l.index]!, shapes[n.index]!)) &&
          !next.slice(0, i).some((m) => sameCurve(shapes[m.index]!, shapes[n.index]!)),
      );
      if (next.length) break;
    }
    if (next.length > 1) return { type: 'branch', path: out, at, next };
    const only = next[0];
    if (!only) {
      const others = near.filter((n) => !out.some((l) => sameCurve(shapes[l.index]!, shapes[n.link.index]!))).map((n) => n.d);
      const nearest = Math.min(toStart, ...others);
      return { type: 'open', path: out, at, nearest: Number.isFinite(nearest) ? nearest : null };
    }
    out.push(only);
    usedShapes.add(only.index);
    length += shapeLength(shapes[only.index]!);
  }
}
