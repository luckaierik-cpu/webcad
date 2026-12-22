import { bboxContains, bboxExpand, bboxOfShape, type BBox } from './bbox';
import { bulgeToArc } from './bulge';
import { arcMidPoint, pointOnCircle } from './arc';
import { chainShapes, chainToPolyline, type Chain } from './chain';
import { distanceToShape } from './closest';
import { polylinePrimitives, vertexPoint } from './polyline';
import type { CircleShape, PolylineShape, Shape } from './shapes';
import { EPS_BULGE, EPS_LEN, EPS_POINT } from './tolerance';
import { cross, distance, midpoint, sub, type Vec2 } from './vec';

/** A closed curve: a circle or a closed polyline. */
export type ContourShape = CircleShape | PolylineShape;

export interface Contour {
  readonly shape: ContourShape;
  /** Indices of the input shapes it consists of, in order along the contour. */
  readonly source: readonly number[];
}

export interface ContourSet {
  readonly contours: readonly Contour[];
  /** Chains that do not close. */
  readonly open: readonly Chain[];
  /** Points where three or more ends meet. */
  readonly branches: readonly Vec2[];
}

/** Closed contours among the shapes, chained with the tolerance tol (see chainShapes). */
export function findContours(shapes: readonly Shape[], tol: number = EPS_POINT): ContourSet {
  const { chains, branches } = chainShapes(shapes, tol);
  const contours = chains
    .filter((c) => c.closed)
    .map((c): Contour => {
      const only = shapes[c.links[0]!.index]!;
      return { shape: only.kind === 'circle' ? only : chainToPolyline(shapes, c), source: c.links.map((l) => l.index) };
    });
  return { contours, open: chains.filter((c) => !c.closed), branches };
}

/** Area between a chord of length L and its arc; positive when the arc runs counter-clockwise. */
function segmentArea(L: number, b: number): number {
  if (Math.abs(b) < EPS_BULGE) return (L * L * b) / 3;
  const k = 1 + b * b;
  return (L * L * (k * k * Math.atan(b) - b * (1 - b * b))) / (8 * b * b);
}

/** Signed area enclosed by a contour: positive = counter-clockwise. Circles are counter-clockwise. */
export function contourArea(s: ContourShape): number {
  if (s.kind === 'circle') return Math.PI * s.r * s.r;
  const v = s.vertices;
  const o = v[0];
  if (!o) return 0;
  // Relative to the first vertex: drawings far from the origin keep their precision.
  return v.reduce((sum, a, i) => {
    const b = v[(i + 1) % v.length]!;
    return sum + cross(sub(a, o), sub(b, o)) / 2 + segmentArea(distance(a, b), a.bulge);
  }, 0);
}

export type Direction = 'ccw' | 'cw';

/** Direction of travel along a contour; null when it encloses no area. */
export function contourDirection(s: ContourShape): Direction | null {
  const a = contourArea(s);
  return Math.abs(a) < EPS_LEN ? null : a > 0 ? 'ccw' : 'cw';
}

/**
 * True when p lies left of the line a→b. A point exactly on the line counts as moved a little to the
 * right (+X), then up: the same rule as the ray crossings in isInside, so nothing is counted twice.
 */
function isLeft(a: Vec2, b: Vec2, p: Vec2): boolean {
  const d = sub(b, a);
  const c = cross(d, sub(p, a));
  if (c !== 0) return c > 0;
  return d.y !== 0 ? d.y < 0 : d.x > 0;
}

export type Location = 'inside' | 'outside' | 'on';

/** Where p lies relative to a contour; within tol of the curve it is "on" it. */
export function locateInContour(p: Vec2, s: ContourShape, tol: number = EPS_POINT): Location {
  if (distanceToShape(p, s) <= tol) return 'on';
  if (s.kind === 'circle') return distance(p, s.center) < s.r ? 'inside' : 'outside';
  // Winding number: of the polygon of chords, plus one turn for each arc whose segment holds p.
  let winding = 0;
  s.vertices.forEach((v, i) => {
    const a = vertexPoint(v);
    const b = vertexPoint(s.vertices[(i + 1) % s.vertices.length]!);
    const left = isLeft(a, b, p);
    if (a.y <= p.y && p.y < b.y && left) winding++;
    else if (b.y <= p.y && p.y < a.y && !left) winding--;
    const arc = bulgeToArc(a, b, v.bulge)?.arc;
    if (!arc || distance(p, arc.center) >= arc.r) return;
    // A counter-clockwise arc bulges to the right of its chord.
    if (v.bulge > 0 && !left) winding++;
    else if (v.bulge < 0 && left) winding--;
  });
  return winding !== 0 ? 'inside' : 'outside';
}

/** Points on a contour used to test where it lies: vertices and middles of segments. */
function samplePoints(s: ContourShape): Vec2[] {
  // Diagonal points too: an inscribed circle touches a rectangle in all four quadrant points.
  if (s.kind === 'circle') return [0, 1, 2, 3, 4, 5, 6, 7].map((k) => pointOnCircle(s.center, s.r, (k * Math.PI) / 4));
  return [
    ...s.vertices.map(vertexPoint),
    ...polylinePrimitives(s).map((p) => (p.kind === 'line' ? midpoint(p.p1, p.p2) : p.kind === 'arc' ? arcMidPoint(p) : p.center)),
  ];
}

/** True when the contour `inner` lies inside `outer` (they may touch; crossing contours have no clear answer). */
export function contourContains(outer: ContourShape, inner: ContourShape, tol: number = EPS_POINT): boolean {
  return contains(measure(outer), measure(inner), tol);
}

interface Measured {
  readonly shape: ContourShape;
  /** Signed. */
  readonly area: number;
  readonly box: BBox;
}

const measure = (shape: ContourShape): Measured => ({ shape, area: contourArea(shape), box: bboxOfShape(shape) });

function contains({ shape: outer, area, box }: Measured, { shape: inner, ...small }: Measured, tol: number): boolean {
  if (Math.abs(area) <= Math.abs(small.area)) return false;
  if (!bboxContains(bboxExpand(box, tol), small.box)) return false;
  for (const p of samplePoints(inner)) {
    const at = locateInContour(p, outer, tol);
    if (at !== 'on') return at === 'inside';
  }
  return false;
}

/** outline = outer edge of a part, pocket = material removed inside it, island = material left in a pocket. */
export type ContourRole = 'outline' | 'pocket' | 'island';

/** Role by the number of contours around: none, odd, even. */
export const roleAtDepth = (depth: number): ContourRole => (depth === 0 ? 'outline' : depth % 2 === 1 ? 'pocket' : 'island');

export interface ContourInfo {
  /** Enclosed area (mm², positive). */
  readonly area: number;
  readonly direction: Direction | null;
  /** Number of contours around this one. */
  readonly depth: number;
  /** Index of the smallest contour around this one; null for an outline. */
  readonly parent: number | null;
  readonly role: ContourRole;
}

/** Direction, area and nesting of every contour, in input order. */
export function analyzeContours(shapes: readonly ContourShape[], tol: number = EPS_POINT): ContourInfo[] {
  const all = shapes.map(measure);
  const areas = all.map((m) => m.area);
  return all.map((m, i) => {
    const around = all.flatMap((o, j) => (j !== i && contains(o, m, tol) ? [j] : []));
    const depth = around.length;
    return {
      area: Math.abs(areas[i]!),
      direction: contourDirection(m.shape),
      depth,
      parent: around.reduce<number | null>((best, j) => (best === null || Math.abs(areas[j]!) < Math.abs(areas[best]!) ? j : best), null),
      role: roleAtDepth(depth),
    };
  });
}
