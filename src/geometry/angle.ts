import { EPS_ANGLE } from './tolerance';
import type { Vec2 } from './vec';

export const TAU = Math.PI * 2;

/** Maps any angle into [0, 2π). */
export function normalizeAngle(a: number): number {
  let r = a % TAU;
  if (r < 0) r += TAU;
  if (r >= TAU) r -= TAU;
  return r;
}

/** Direction angle of a vector in [0, 2π). */
export const angleOf = (v: Vec2): number => normalizeAngle(Math.atan2(v.y, v.x));

export const degToRad = (d: number): number => (d * Math.PI) / 180;
export const radToDeg = (r: number): number => (r * 180) / Math.PI;

/** Counter-clockwise sweep from start to end, in (0, 2π]. Equal angles mean a full turn. */
export function ccwSweep(start: number, end: number): number {
  const s = normalizeAngle(end - start);
  return s < EPS_ANGLE ? TAU : s;
}

/** True if angle a lies on the CCW range start→end (inclusive), with angular tolerance tol. */
export function isAngleInCcwRange(a: number, start: number, end: number, tol: number = EPS_ANGLE): boolean {
  const sweep = ccwSweep(start, end);
  const d = normalizeAngle(a - start);
  return d <= sweep + tol || d >= TAU - tol;
}
