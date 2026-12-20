import { EPS_LEN, EPS_POINT } from './tolerance';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export const vec = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => vec(a.x + b.x, a.y + b.y);
export const sub = (a: Vec2, b: Vec2): Vec2 => vec(a.x - b.x, a.y - b.y);
export const scale = (a: Vec2, s: number): Vec2 => vec(a.x * s, a.y * s);
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
/** Z component of the 3D cross product; > 0 when b is counter-clockwise from a. */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Left-hand normal (rotated +90°). */
export const perp = (a: Vec2): Vec2 => vec(-a.y, a.x);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => vec(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const midpoint = (a: Vec2, b: Vec2): Vec2 => lerp(a, b, 0.5);
export const fromPolar = (r: number, angle: number): Vec2 => vec(r * Math.cos(angle), r * Math.sin(angle));

/** Unit vector, or null for a (near) zero vector. */
export function normalize(a: Vec2): Vec2 | null {
  const l = length(a);
  return l < EPS_LEN ? null : vec(a.x / l, a.y / l);
}

export function rotateAround(p: Vec2, center: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return vec(center.x + dx * c - dy * s, center.y + dx * s + dy * c);
}

export const pointsEqual = (a: Vec2, b: Vec2, tol: number = EPS_POINT): boolean => distance(a, b) <= tol;
