import { angleOf, normalizeAngle } from './angle';
import { arcShape, circleShape, dimensionShape, lineShape, polylineShape, textShape, type AnyShape, type Shape } from './shapes';
import { mirrorText } from './text';
import { EPS_POINT, EPS_REL } from './tolerance';
import { add, distance, dot, rotateAround, scale, sub, vec, type Vec2 } from './vec';

/** Moves a shape by the vector d. */
export function translateShape(s: Shape, d: Vec2): Shape;
export function translateShape(s: AnyShape, d: Vec2): AnyShape;
export function translateShape(s: AnyShape, d: Vec2): AnyShape {
  switch (s.kind) {
    case 'dimension':
      return dimensionShape(s.dimType, add(s.p1, d), add(s.p2, d), add(s.loc, d), s.rotation);
    case 'text':
      return textShape(add(s.pos, d), s.height, s.angle, s.value);
    case 'line':
      return lineShape(add(s.p1, d), add(s.p2, d));
    case 'circle':
      return circleShape(add(s.center, d), s.r);
    case 'arc':
      return arcShape(add(s.center, d), s.r, s.start, s.end);
    case 'polyline':
      return polylineShape(
        s.vertices.map((v) => ({ x: v.x + d.x, y: v.y + d.y, bulge: v.bulge })),
        s.closed,
      );
  }
}

/** Rotates a shape around center by angle (radians, CCW positive). */
export function rotateShape(s: Shape, center: Vec2, angle: number): Shape;
export function rotateShape(s: AnyShape, center: Vec2, angle: number): AnyShape;
export function rotateShape(s: AnyShape, center: Vec2, angle: number): AnyShape {
  const r = (p: Vec2) => rotateAround(p, center, angle);
  switch (s.kind) {
    case 'dimension':
      return dimensionShape(s.dimType, r(s.p1), r(s.p2), r(s.loc), normalizeAngle(s.rotation + angle));
    case 'text':
      return textShape(r(s.pos), s.height, normalizeAngle(s.angle + angle), s.value);
    case 'line':
      return lineShape(r(s.p1), r(s.p2));
    case 'circle':
      return circleShape(r(s.center), s.r);
    case 'arc':
      return arcShape(r(s.center), s.r, normalizeAngle(s.start + angle), normalizeAngle(s.end + angle));
    case 'polyline':
      return polylineShape(
        s.vertices.map((v) => {
          const p = r(vec(v.x, v.y));
          return { x: p.x, y: p.y, bulge: v.bulge };
        }),
        s.closed,
      );
  }
}

/** Reflection of point p across the infinite line through a and b (a must differ from b). */
export function reflectPoint(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const d = sub(b, a);
  const t = dot(sub(p, a), d) / dot(d, d);
  const foot = add(a, scale(d, t));
  return sub(scale(foot, 2), p);
}

/**
 * Mirrors a shape across the line a–b. Arcs stay CCW: a reflection reverses orientation, so the
 * mirrored start is the reflected end. Polyline bulges change sign. Dimensions and texts stay readable.
 * Null when a and b coincide.
 */
export function mirrorShape(s: Shape, a: Vec2, b: Vec2): Shape | null;
export function mirrorShape(s: AnyShape, a: Vec2, b: Vec2): AnyShape | null;
export function mirrorShape(s: AnyShape, a: Vec2, b: Vec2): AnyShape | null {
  if (distance(a, b) < EPS_POINT) return null;
  const m = (p: Vec2) => reflectPoint(p, a, b);
  const phi = angleOf(sub(b, a));
  switch (s.kind) {
    case 'dimension':
      // Text stays readable: it is derived from the mirrored definition points.
      return dimensionShape(s.dimType, m(s.p1), m(s.p2), m(s.loc), normalizeAngle(2 * phi - s.rotation));
    case 'text':
      return mirrorText(s, m);
    case 'line':
      return lineShape(m(s.p1), m(s.p2));
    case 'circle':
      return circleShape(m(s.center), s.r);
    case 'arc':
      return arcShape(m(s.center), s.r, normalizeAngle(2 * phi - s.end), normalizeAngle(2 * phi - s.start));
    case 'polyline':
      return polylineShape(
        s.vertices.map((v) => {
          const p = m(vec(v.x, v.y));
          return { x: p.x, y: p.y, bulge: -v.bulge };
        }),
        s.closed,
      );
  }
}

/**
 * Scales a shape uniformly around base by factor (> 0). Arc angles and polyline bulges are
 * unchanged; dimensions scale their definition points (the measured value follows).
 * Null for a factor that is zero, negative or not finite.
 */
export function scaleShape(s: Shape, base: Vec2, factor: number): Shape | null;
export function scaleShape(s: AnyShape, base: Vec2, factor: number): AnyShape | null;
export function scaleShape(s: AnyShape, base: Vec2, factor: number): AnyShape | null {
  if (!Number.isFinite(factor) || factor < EPS_REL) return null;
  const f = (p: Vec2) => add(base, scale(sub(p, base), factor));
  switch (s.kind) {
    case 'dimension':
      return dimensionShape(s.dimType, f(s.p1), f(s.p2), f(s.loc), s.rotation);
    case 'text':
      return textShape(f(s.pos), s.height * factor, s.angle, s.value);
    case 'line':
      return lineShape(f(s.p1), f(s.p2));
    case 'circle':
      return circleShape(f(s.center), s.r * factor);
    case 'arc':
      return arcShape(f(s.center), s.r * factor, s.start, s.end);
    case 'polyline':
      return polylineShape(
        s.vertices.map((v) => {
          const p = f(vec(v.x, v.y));
          return { x: p.x, y: p.y, bulge: v.bulge };
        }),
        s.closed,
      );
  }
}
