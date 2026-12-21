import { angleOf, ccwSweep, isAngleInCcwRange, normalizeAngle } from './angle';
import { arcShape, type ArcShape, type CircleShape } from './shapes';
import { EPS_POINT, EPS_REL } from './tolerance';
import { add, cross, fromPolar, length, sub, vec, type Vec2 } from './vec';

export const pointOnCircle = (center: Vec2, r: number, angle: number): Vec2 => add(center, fromPolar(r, angle));
export const arcStartPoint = (a: ArcShape): Vec2 => pointOnCircle(a.center, a.r, a.start);
export const arcEndPoint = (a: ArcShape): Vec2 => pointOnCircle(a.center, a.r, a.end);
export const arcSweep = (a: ArcShape): number => ccwSweep(a.start, a.end);
export const arcMidPoint = (a: ArcShape): Vec2 => pointOnCircle(a.center, a.r, a.start + arcSweep(a) / 2);

/** Quadrant points (0°, 90°, 180°, 270°) of a circle, or those lying on an arc's CCW range. */
export function quadrantPoints(c: CircleShape | ArcShape): Vec2[] {
  const out: Vec2[] = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    if (c.kind === 'circle' || isAngleInCcwRange(a, c.start, c.end)) out.push(pointOnCircle(c.center, c.r, a));
  }
  return out;
}
export const arcLength = (a: ArcShape): number => a.r * arcSweep(a);

/** Circle through three points; null when the points are (nearly) collinear or coincident. */
export function circumcenter(p1: Vec2, p2: Vec2, p3: Vec2): Vec2 | null {
  // Translate to p1 for numerical stability.
  const b = sub(p2, p1);
  const c = sub(p3, p1);
  const lb = length(b);
  const lc = length(c);
  const lbc = length(sub(c, b));
  if (lb < EPS_POINT || lc < EPS_POINT || lbc < EPS_POINT) return null;
  const cr = cross(b, c);
  if (Math.abs(cr) <= EPS_REL * lb * lc) return null;
  const d = 2 * cr;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const ux = (c.y * b2 - b.y * c2) / d;
  const uy = (b.x * c2 - c.x * b2) / d;
  return add(p1, vec(ux, uy));
}

/** Arc starting at p1, passing through p2 and ending at p3 (stored CCW). Null if collinear. */
export function arcFrom3Points(p1: Vec2, p2: Vec2, p3: Vec2): ArcShape | null {
  const c = circumcenter(p1, p2, p3);
  if (!c) return null;
  const r = length(sub(p1, c));
  const ccw = cross(sub(p2, p1), sub(p3, p1)) > 0;
  const a1 = angleOf(sub(p1, c));
  const a3 = angleOf(sub(p3, c));
  return ccw ? arcShape(c, r, a1, a3) : arcShape(c, r, a3, a1);
}

/** CCW arc from start point around center to the ray through end (AutoCAD Start-Center-End). */
export function arcFromStartCenterEnd(start: Vec2, center: Vec2, end: Vec2): ArcShape | null {
  const r = length(sub(start, center));
  if (r < EPS_POINT || length(sub(end, center)) < EPS_POINT) return null;
  return arcShape(center, r, angleOf(sub(start, center)), angleOf(sub(end, center)));
}

/** Arc with angles normalized to [0, 2π). */
export const normalizeArc = (a: ArcShape): ArcShape =>
  arcShape(a.center, a.r, normalizeAngle(a.start), normalizeAngle(a.end));
