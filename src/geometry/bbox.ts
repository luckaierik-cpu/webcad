import { isAngleInCcwRange } from './angle';
import { arcEndPoint, arcStartPoint } from './arc';
import { dimensionPoints } from './dimension';
import { primitivesOf } from './primitives';
import type { AnyShape, Primitive } from './shapes';
import { textCorners } from './text';
import type { Vec2 } from './vec';

export interface BBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export const EMPTY_BBOX: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

export const isEmptyBBox = (b: BBox): boolean => b.minX > b.maxX || b.minY > b.maxY;

export function bboxOfPoints(points: readonly Vec2[]): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export const bboxUnion = (a: BBox, b: BBox): BBox => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY),
});

export const bboxExpand = (b: BBox, d: number): BBox => ({
  minX: b.minX - d,
  minY: b.minY - d,
  maxX: b.maxX + d,
  maxY: b.maxY + d,
});

export const bboxIntersects = (a: BBox, b: BBox): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

/** True if inner lies completely inside outer. */
export const bboxContains = (outer: BBox, inner: BBox): boolean =>
  inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY;

export function bboxOfPrimitive(p: Primitive): BBox {
  switch (p.kind) {
    case 'line':
      return bboxOfPoints([p.p1, p.p2]);
    case 'circle':
      return { minX: p.center.x - p.r, minY: p.center.y - p.r, maxX: p.center.x + p.r, maxY: p.center.y + p.r };
    case 'arc': {
      const pts: Vec2[] = [arcStartPoint(p), arcEndPoint(p)];
      const quadrants: [number, Vec2][] = [
        [0, { x: p.center.x + p.r, y: p.center.y }],
        [Math.PI / 2, { x: p.center.x, y: p.center.y + p.r }],
        [Math.PI, { x: p.center.x - p.r, y: p.center.y }],
        [(3 * Math.PI) / 2, { x: p.center.x, y: p.center.y - p.r }],
      ];
      for (const [a, q] of quadrants) if (isAngleInCcwRange(a, p.start, p.end)) pts.push(q);
      return bboxOfPoints(pts);
    }
  }
}

export function bboxOfShape(s: AnyShape): BBox {
  if (s.kind === 'dimension') return bboxOfPoints(dimensionPoints(s));
  if (s.kind === 'text') return bboxOfPoints(textCorners(s));
  if (s.kind === 'polyline') {
    let b = bboxOfPoints(s.vertices);
    for (const p of primitivesOf(s)) b = bboxUnion(b, bboxOfPrimitive(p));
    return b;
  }
  return bboxOfPrimitive(s);
}
