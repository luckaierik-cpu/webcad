import { paramOf, paramRange, pointAt, subShape } from './curve';
import { dedupePoints, intersectShapes, selfIntersections } from './intersect';
import type { Shape } from './shapes';
import { EPS_PARAM, EPS_POINT } from './tolerance';
import { distance, type Vec2 } from './vec';

export type TrimResult =
  /** The picked part was removed; the remaining pieces replace the shape (0–2 pieces). */
  | { readonly kind: 'pieces'; readonly pieces: readonly Shape[] }
  /** No cutting edge crosses the shape: the whole shape is deleted (AutoCAD quick mode). */
  | { readonly kind: 'erase' }
  /** A cyclic shape cut only once cannot be trimmed. */
  | { readonly kind: 'none'; readonly reason: 'singleCut' };

/** All points where cutting edges (and, for polylines, the shape itself) cross the target. */
export function cutPoints(target: Shape, cutters: readonly Shape[]): Vec2[] {
  const pts: Vec2[] = [];
  for (const c of cutters) pts.push(...intersectShapes(target, c));
  pts.push(...selfIntersections(target));
  return dedupePoints(pts);
}

/**
 * Quick trim (every other object is a cutting edge): removes the part of target between the
 * nearest cuts around the pick point.
 * - A tangency counts as a cut (one intersection point).
 * - On open shapes, a cut that coincides with the shape's own endpoint is ignored, so an object
 *   that merely touches an edge with its end is not "cut" there.
 */
export function trimShape(target: Shape, cutters: readonly Shape[], pick: Vec2): TrimResult {
  const range = paramRange(target);
  const pts = cutPoints(target, cutters);
  const up = paramOf(target, pick);

  if (!range.cyclic) {
    const start = pointAt(target, 0);
    const end = pointAt(target, range.max);
    const cuts = pts
      .filter((p) => distance(p, start) > EPS_POINT && distance(p, end) > EPS_POINT)
      .map((p) => paramOf(target, p))
      .sort((a, b) => a - b);
    if (cuts.length === 0) return { kind: 'erase' };
    let a = 0;
    let b = range.max;
    for (const c of cuts) {
      if (c <= up) a = c;
      else {
        b = c;
        break;
      }
    }
    const pieces: Shape[] = [];
    if (a > EPS_PARAM) pieces.push(subShape(target, 0, a));
    if (b < range.max - EPS_PARAM) pieces.push(subShape(target, b, range.max));
    return { kind: 'pieces', pieces };
  }

  const cuts = pts.map((p) => normalizeParam(paramOf(target, p), range.max)).sort((a, b) => a - b);
  const unique = cuts.filter((c, i) => i === 0 || c - cuts[i - 1]! > EPS_PARAM);
  if (unique.length > 1 && unique[unique.length - 1]! - unique[0]! > range.max - EPS_PARAM) unique.pop();
  if (unique.length === 0) return { kind: 'erase' };
  if (unique.length === 1) return { kind: 'none', reason: 'singleCut' };
  // Cyclic interval containing the pick: from the last cut ≤ pick to the next cut.
  let ai = unique.length - 1;
  for (let i = 0; i < unique.length; i++) if (unique[i]! <= up) ai = i;
  const a = unique[ai]!;
  const b = unique[(ai + 1) % unique.length]!;
  // Keep the complement: from b around to a.
  return { kind: 'pieces', pieces: [subShape(target, b, a)] };
}

function normalizeParam(u: number, period: number): number {
  const w = ((u % period) + period) % period;
  return w > period - EPS_PARAM ? 0 : w;
}
