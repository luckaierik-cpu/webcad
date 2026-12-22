import { bboxContains, bboxIntersects, bboxOfShape, type BBox } from './bbox';
import { intersectPrimitives } from './intersect';
import { primitivesOf } from './primitives';
import { lineShape, type AnyShape, type LineShape } from './shapes';
import { isInsideText } from './text';
import { vec } from './vec';

/** Normalized rectangle spanned by two arbitrary corners. */
export function rectFromCorners(a: { x: number; y: number }, b: { x: number; y: number }): BBox {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

export function rectEdges(r: BBox): LineShape[] {
  const a = vec(r.minX, r.minY);
  const b = vec(r.maxX, r.minY);
  const c = vec(r.maxX, r.maxY);
  const d = vec(r.minX, r.maxY);
  return [lineShape(a, b), lineShape(b, c), lineShape(c, d), lineShape(d, a)];
}

/** Window selection: the shape lies completely inside the rectangle (boundary inclusive). */
export const shapeInsideRect = (s: AnyShape, r: BBox): boolean => bboxContains(r, bboxOfShape(s));

/**
 * Crossing selection: the shape lies inside the rectangle or touches/crosses its boundary.
 * A shape that encloses the whole rectangle without touching it is not selected (as in AutoCAD).
 */
export function shapeCrossesRect(s: AnyShape, r: BBox): boolean {
  if (!bboxIntersects(bboxOfShape(s), r)) return false;
  if (shapeInsideRect(s, r)) return true;
  // A text is a filled box: a rectangle inside it touches the text.
  if (s.kind === 'text' && isInsideText(s, vec(r.minX, r.minY))) return true;
  const edges = rectEdges(r);
  for (const p of primitivesOf(s)) {
    for (const e of edges) if (intersectPrimitives(p, e).length > 0) return true;
  }
  return false;
}
