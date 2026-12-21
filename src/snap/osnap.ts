import { arcEndPoint, arcMidPoint, arcStartPoint, quadrantPoints } from '../geometry/arc';
import { bboxIntersects, bboxOfShape, type BBox } from '../geometry/bbox';
import { closestPointOnPrimitive, perpendicularPoints } from '../geometry/closest';
import { intersectPrimitives } from '../geometry/intersect';
import { primitivesOf } from '../geometry/primitives';
import type { Primitive, Shape } from '../geometry/shapes';
import { tangentPointsOnCurve } from '../geometry/tangent';
import { distance, midpoint, type Vec2 } from '../geometry/vec';

export type SnapKind =
  | 'endpoint'
  | 'midpoint'
  | 'center'
  | 'quadrant'
  | 'intersection'
  | 'perpendicular'
  | 'tangent'
  | 'nearest';

/** Order of the modes in the snap menu. */
export const SNAP_KINDS: readonly SnapKind[] = [
  'endpoint',
  'midpoint',
  'center',
  'quadrant',
  'intersection',
  'perpendicular',
  'tangent',
  'nearest',
];

/**
 * Lower value wins when several snaps fall inside the aperture; equal values go to the nearer one.
 * Quadrant, tangent and a directly hovered center share a rank, so on a small circle (radius below
 * the aperture) the marker nearest the cursor wins. A center found by hovering the curve ranks last
 * (CENTER_FROM_CURVE_RANK), after nearest.
 */
const PRIORITY: Record<SnapKind, number> = {
  endpoint: 0,
  intersection: 1,
  midpoint: 2,
  quadrant: 3,
  tangent: 3,
  center: 3,
  perpendicular: 4,
  nearest: 5,
};

export type SnapModes = Readonly<Record<SnapKind, boolean>>;

export const ALL_SNAP_MODES: SnapModes = {
  endpoint: true,
  midpoint: true,
  center: true,
  quadrant: true,
  intersection: true,
  perpendicular: true,
  tangent: true,
  nearest: true,
};

/**
 * Modes on at start. Nearest is off (as in AutoCAD): it would catch every point near a curve and
 * override ORTO and free points.
 */
export const DEFAULT_SNAP_MODES: SnapModes = { ...ALL_SNAP_MODES, nearest: false };

export interface SnapResult {
  readonly point: Vec2;
  readonly kind: SnapKind;
}

interface Candidate extends SnapResult {
  readonly dist: number;
  readonly rank: number;
}

/** Center found by hovering the curve (not the center itself) ranks after nearest. */
const CENTER_FROM_CURVE_RANK = PRIORITY.nearest + 0.5;

/**
 * Finds the best object snap near the cursor.
 * @param shapes   visible, snappable shapes
 * @param aperture search radius in world units
 * @param base     base point of the current prompt (needed for perpendicular and tangent)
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
  const consider = (point: Vec2, kind: SnapKind, dist = distance(point, cursor), rank = PRIORITY[kind]) => {
    if (modes[kind] && dist <= aperture) cands.push({ point, kind, dist, rank });
  };
  const considerCenter = (p: Exclude<Primitive, { kind: 'line' }>) => {
    const atCenter = distance(p.center, cursor);
    if (atCenter <= aperture) consider(p.center, 'center', atCenter);
    else consider(p.center, 'center', distance(closestPointOnPrimitive(cursor, p), cursor), CENTER_FROM_CURVE_RANK);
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
        considerCenter(p);
        break;
      case 'circle':
        considerCenter(p);
        break;
    }
    if (p.kind !== 'line') {
      if (modes.quadrant) for (const q of quadrantPoints(p)) consider(q, 'quadrant');
      if (base && modes.tangent) for (const q of tangentPointsOnCurve(base, p)) consider(q, 'tangent');
    }
    if (base && modes.perpendicular) for (const q of perpendicularPoints(base, p)) consider(q, 'perpendicular');
    if (modes.nearest) consider(closestPointOnPrimitive(cursor, p), 'nearest');
  }
  if (modes.intersection) {
    for (let i = 0; i < near.length; i++) {
      for (let j = i + 1; j < near.length; j++) {
        for (const q of intersectPrimitives(near[i]!, near[j]!)) consider(q, 'intersection');
      }
    }
  }
  cands.sort((a, b) => a.rank - b.rank || a.dist - b.dist);
  const best = cands[0];
  return best ? { point: best.point, kind: best.kind } : null;
}
