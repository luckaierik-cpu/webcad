import { angleOf } from './angle';
import { arcShape, type ArcShape } from './shapes';
import { EPS_POINT } from './tolerance';
import { add, distance, midpoint, perp, scale, sub, type Vec2 } from './vec';

export interface BulgeArc {
  /** Arc stored CCW. */
  readonly arc: ArcShape;
  /** True when the segment runs clockwise (p1 is the arc's end, p2 its start). */
  readonly reversed: boolean;
}

/** Converts a polyline bulge segment p1→p2 to an arc. Null for a straight or degenerate segment. */
export function bulgeToArc(p1: Vec2, p2: Vec2, bulge: number): BulgeArc | null {
  const L = distance(p1, p2);
  if (L < EPS_POINT || bulge === 0) return null;
  const chord = sub(p2, p1);
  const leftNormal = scale(perp(chord), 1 / L);
  // Signed distance of the center from the chord midpoint along the left normal.
  const d = (L * (1 - bulge * bulge)) / (4 * bulge);
  const center = add(midpoint(p1, p2), scale(leftNormal, d));
  const r = distance(center, p1);
  const a1 = angleOf(sub(p1, center));
  const a2 = angleOf(sub(p2, center));
  return bulge > 0
    ? { arc: arcShape(center, r, a1, a2), reversed: false }
    : { arc: arcShape(center, r, a2, a1), reversed: true };
}

/** Bulge for a segment with the given included angle (radians, > 0); negative when clockwise. */
export const bulgeFromSweep = (sweep: number, ccw: boolean): number => Math.tan(sweep / 4) * (ccw ? 1 : -1);
