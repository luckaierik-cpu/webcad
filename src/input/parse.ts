import { degToRad } from '../geometry/angle';
import { add, fromPolar, vec, type Vec2 } from '../geometry/vec';

export type CoordInput =
  | { readonly kind: 'cartesian'; readonly relative: boolean; readonly x: number; readonly y: number }
  | { readonly kind: 'polar'; readonly relative: boolean; readonly dist: number; readonly angleDeg: number };

const NUM = String.raw`[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?`;
const CARTESIAN = new RegExp(`^(@)?(${NUM}),(${NUM})$`);
const POLAR = new RegExp(`^(@)?(${NUM})<(${NUM})$`);
const NUMBER = new RegExp(`^${NUM}$`);

/**
 * Parses AutoCAD-style coordinate input: `10,20`, `@10,5`, `@50<30`, `50<30`, `@` (= last point).
 * Decimal separator is a dot; the comma separates coordinates. Whitespace is ignored.
 */
export function parseCoordinate(text: string): CoordInput | null {
  const s = text.replace(/\s+/g, '');
  if (s === '@') return { kind: 'cartesian', relative: true, x: 0, y: 0 };
  let m = CARTESIAN.exec(s);
  if (m) return { kind: 'cartesian', relative: m[1] === '@', x: Number(m[2]), y: Number(m[3]) };
  m = POLAR.exec(s);
  if (m) return { kind: 'polar', relative: m[1] === '@', dist: Number(m[2]), angleDeg: Number(m[3]) };
  return null;
}

/** Resolves parsed input to a world point. Relative input without a last point is relative to the origin. */
export function resolveCoordinate(c: CoordInput, lastPoint: Vec2 | null): Vec2 {
  const origin = c.relative && lastPoint ? lastPoint : vec(0, 0);
  const offset = c.kind === 'cartesian' ? vec(c.x, c.y) : fromPolar(c.dist, degToRad(c.angleDeg));
  return add(origin, offset);
}

export function parseNumber(text: string): number | null {
  const s = text.trim();
  return NUMBER.test(s) ? Number(s) : null;
}

export { normalizeName } from '../util/text';
