import type { Vec2 } from './vec';

/** Pure geometric shapes (no identity, no layer). Entities in the model extend these. */
export interface LineShape {
  readonly kind: 'line';
  readonly p1: Vec2;
  readonly p2: Vec2;
}

export interface CircleShape {
  readonly kind: 'circle';
  readonly center: Vec2;
  readonly r: number;
}

/** Arc is always counter-clockwise from start to end (radians). */
export interface ArcShape {
  readonly kind: 'arc';
  readonly center: Vec2;
  readonly r: number;
  readonly start: number;
  readonly end: number;
}

/** Polyline vertex; bulge = tan(θ/4) of the segment starting at this vertex (θ > 0 = CCW). */
export interface PolyVertex {
  readonly x: number;
  readonly y: number;
  readonly bulge: number;
}

export interface PolylineShape {
  readonly kind: 'polyline';
  readonly vertices: readonly PolyVertex[];
  readonly closed: boolean;
}

export type Shape = LineShape | CircleShape | ArcShape | PolylineShape;

/** Atomic curve pieces that all algorithms operate on. */
export type Primitive = LineShape | CircleShape | ArcShape;

export const lineShape = (p1: Vec2, p2: Vec2): LineShape => ({ kind: 'line', p1, p2 });
export const circleShape = (center: Vec2, r: number): CircleShape => ({ kind: 'circle', center, r });
export const arcShape = (center: Vec2, r: number, start: number, end: number): ArcShape => ({
  kind: 'arc',
  center,
  r,
  start,
  end,
});
export const polylineShape = (vertices: readonly PolyVertex[], closed: boolean): PolylineShape => ({
  kind: 'polyline',
  vertices,
  closed,
});
