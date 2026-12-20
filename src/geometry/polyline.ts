import { bulgeToArc } from './bulge';
import { lineShape, type PolyVertex, type PolylineShape, type Primitive } from './shapes';
import { EPS_POINT } from './tolerance';
import { distance, vec, type Vec2 } from './vec';

export const vertexPoint = (v: PolyVertex): Vec2 => vec(v.x, v.y);
export const polyVertex = (p: Vec2, bulge = 0): PolyVertex => ({ x: p.x, y: p.y, bulge });

/** Number of segments of a polyline. */
export const segmentCount = (pl: PolylineShape): number =>
  pl.vertices.length < 2 ? 0 : pl.closed ? pl.vertices.length : pl.vertices.length - 1;

/** Segment i as a primitive (line or arc); null for a zero-length segment. */
export function polylineSegment(pl: PolylineShape, i: number): Primitive | null {
  const n = pl.vertices.length;
  const v1 = pl.vertices[i];
  const v2 = pl.vertices[(i + 1) % n];
  if (!v1 || !v2) return null;
  const p1 = vertexPoint(v1);
  const p2 = vertexPoint(v2);
  if (distance(p1, p2) < EPS_POINT) return null;
  const ba = bulgeToArc(p1, p2, v1.bulge);
  return ba ? ba.arc : lineShape(p1, p2);
}

/** All non-degenerate segments as primitives, in order. */
export function polylinePrimitives(pl: PolylineShape): Primitive[] {
  const out: Primitive[] = [];
  const n = segmentCount(pl);
  for (let i = 0; i < n; i++) {
    const s = polylineSegment(pl, i);
    if (s) out.push(s);
  }
  return out;
}
