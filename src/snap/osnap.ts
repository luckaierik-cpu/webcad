import { arcEndPoint, arcMidPoint, arcStartPoint } from '../geometry/arc';
import { bboxIntersects, bboxOfShape, type BBox } from '../geometry/bbox';
import { closestPointOnPrimitive, perpendicularPoints } from '../geometry/closest';
import { intersectPrimitives } from '../geometry/intersect';
import { primitivesOf } from '../geometry/primitives';
import type { Primitive, Shape } from '../geometry/shapes';
import { distance, midpoint, type Vec2 } from '../geometry/vec';

export type SnapKind = 'endpoint' | 'midpoint' | 'center' | 'intersection' | 'perpendicular';

export const SNAP_KINDS: readonly SnapKind[] = ['endpoint', 'midpoint', 'center', 'intersection', 'perpendicular'];

/** Lower value wins when several snaps fall inside the aperture. */
const PRIORITY: Record<SnapKind, number> = { endpoint: 0, intersection: 1, midpoint: 2, center: 3, perpendicular: 4 };

export type SnapModes = Readonly<Record<SnapKind, boolean>>;

export const ALL_SNAP_MODES: SnapModes = {
  endpoint: true,
  midpoint: true,
  center: true,
  intersection: true,
  perpendicular: true,
};

export interface SnapResult {
  readonly point: Vec2;
  readonly kind: SnapKind;
}

interface Candidate extends SnapResult {
  readonly dist: number;
}

/**
 * Finds the best object snap near the cursor.
 * @param shapes   visible, snappable shapes
 * @param aperture search radius in world units
 * @param base     base point of the current prompt (needed for perpendicular)
 */
export function findSnap(
  shapes: Iterable<Shape>,
  cursor: Vec2,
  aperture: number,
  modes: SnapModes,
  base: Vec2 | null = null,
): SnapResult | null {
  const box: BBox = { minX: cursor.x - aperture, minY: cursor.y - aperture, maxX: cursor.x + aperture, maxY: cursor.y + aperture };
  const near: Primitive[] = [];
  for (const s of shapes) {
    if (!bboxIntersects(bboxOfShape(s), box)) continue;
    for (const p of primitivesOf(s)) {
      if (distance(closestPointOnPrimitive(cursor, p), cursor) <= aperture) near.push(p);
      else if (p.kind !== 'line' && modes.center && distance(p.center, cursor) <= aperture) near.push(p);
    }
  }
  const cands: Candidate[] = [];
  const consider = (point: Vec2, kind: SnapKind, dist = distance(point, cursor)) => {
    if (modes[kind] && dist <= aperture) cands.push({ point, kind, dist });
  };

  for (const p of near) {
    switch (p.kind) {
      case 'line':
        consider(p.p1, 'endpoint');
        consider(p.p2, 'endpoint');
        consider(midpoint(p.p1, p.p2), 'midpoint');
        break;
      case 'arc':
        consider(arcStartPoint(p), 'endpoint');
        consider(arcEndPoint(p), 'endpoint');
        consider(arcMidPoint(p), 'midpoint');
        consider(p.center, 'center', centerDistance(p, cursor));
        break;
      case 'circle':
        consider(p.center, 'center', centerDistance(p, cursor));
        break;
    }
    if (base && modes.perpendicular) for (const q of perpendicularPoints(base, p)) consider(q, 'perpendicular');
  }
  if (modes.intersection) {
    for (let i = 0; i < near.length; i++) {
      for (let j = i + 1; j < near.length; j++) {
        for (const q of intersectPrimitives(near[i]!, near[j]!)) consider(q, 'intersection');
      }
    }
  }
  cands.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || a.dist - b.dist);
  const best = cands[0];
  return best ? { point: best.point, kind: best.kind } : null;
}

/** Center snap triggers when hovering the center itself or the circle/arc's curve. */
function centerDistance(p: Exclude<Primitive, { kind: 'line' }>, cursor: Vec2): number {
  return Math.min(distance(p.center, cursor), distance(closestPointOnPrimitive(cursor, p), cursor));
}
