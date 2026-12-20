import { describe, expect, it } from 'vitest';
import { offsetPolyline, offsetPrimitive, offsetShape, offsetThrough, offsetTowards, signedSideDistance } from './offset';
import { arcShape, circleShape, lineShape, polylineShape, type PolylineShape } from './shapes';
import { expectPoint } from './testutil';
import { vec } from './vec';

const rect = (w: number, h: number): PolylineShape =>
  polylineShape(
    [
      { x: 0, y: 0, bulge: 0 },
      { x: w, y: 0, bulge: 0 },
      { x: w, y: h, bulge: 0 },
      { x: 0, y: h, bulge: 0 },
    ],
    true,
  );

describe('offset – lines', () => {
  const l = lineShape(vec(0, 0), vec(10, 0));
  it('positive distance goes left of the direction of travel', () => {
    expect(offsetPrimitive(l, 2)).toEqual(lineShape(vec(0, 2), vec(10, 2)));
    expect(offsetPrimitive(l, -2)).toEqual(lineShape(vec(0, -2), vec(10, -2)));
  });
  it('side point chooses the side', () => {
    expect(offsetTowards(l, 3, vec(5, -1))).toEqual(lineShape(vec(0, -3), vec(10, -3)));
  });
  it('side point exactly on the line is ambiguous → null', () => {
    expect(offsetTowards(l, 3, vec(5, 0))).toBeNull();
  });
  it('through point uses the perpendicular distance', () => {
    expect(offsetThrough(l, vec(20, 4))).toEqual(lineShape(vec(0, 4), vec(10, 4)));
  });
  it('zero-length line cannot be offset', () => {
    expect(offsetPrimitive(lineShape(vec(1, 1), vec(1, 1)), 1)).toBeNull();
  });
});

describe('offset – circles and arcs', () => {
  const c = circleShape(vec(0, 0), 5);
  const a = arcShape(vec(0, 0), 5, 0, Math.PI / 2);
  it('outside / inside', () => {
    expect(offsetTowards(c, 2, vec(10, 0))).toEqual(circleShape(vec(0, 0), 7));
    expect(offsetTowards(c, 2, vec(1, 0))).toEqual(circleShape(vec(0, 0), 3));
    expect(offsetTowards(a, 2, vec(1, 1))).toEqual(arcShape(vec(0, 0), 3, 0, Math.PI / 2));
  });
  it('inner offset with distance greater than the radius is impossible → null', () => {
    expect(offsetTowards(c, 6, vec(1, 0))).toBeNull();
    expect(offsetTowards(a, 8, vec(1, 1))).toBeNull();
  });
  it('inner offset with distance equal to the radius (zero radius) → null', () => {
    expect(offsetTowards(c, 5, vec(1, 0))).toBeNull();
    expect(offsetTowards(a, 5, vec(1, 1))).toBeNull();
  });
  it('outer offset is always possible, even for large distances', () => {
    expect(offsetTowards(a, 100, vec(10, 10))).toEqual(arcShape(vec(0, 0), 105, 0, Math.PI / 2));
  });
  it('through point', () => {
    expect(offsetThrough(c, vec(0, 8))).toEqual(circleShape(vec(0, 0), 8));
    expect(offsetThrough(c, vec(0, 5))).toBeNull(); // point on the circle
  });
});

describe('offset – polylines', () => {
  it('rectangle outward: sharp corners by extending the segments', () => {
    const r = rect(10, 5);
    // The rectangle is CCW, so a negative distance (right of travel) goes outside.
    expect(signedSideDistance(r, vec(-1, 2))).toBeLessThan(0);
    const o = offsetTowards(r, 1, vec(-1, 2));
    if (!o || o.kind !== 'polyline') throw new Error();
    expect(o.closed).toBe(true);
    expect(o.vertices.map((v) => [v.x, v.y])).toEqual([
      [-1, -1],
      [11, -1],
      [11, 6],
      [-1, 6],
    ]);
  });
  it('rectangle inward', () => {
    const o = offsetShape(rect(10, 6), 1);
    if (!o || o.kind !== 'polyline') throw new Error();
    expect(o.vertices.map((v) => [v.x, v.y])).toEqual([
      [1, 1],
      [9, 1],
      [9, 5],
      [1, 5],
    ]);
  });
  it('inward offset larger than half the width collapses → null', () => {
    expect(offsetShape(rect(10, 4), 3)).toBeNull();
  });
  it('rounded rectangle (R2 corners) offset outward keeps tangent arcs with r+d', () => {
    const b = Math.tan(Math.PI / 8);
    // 10×6 rectangle with R2 corners, CCW.
    const rr = polylineShape(
      [
        { x: 2, y: 0, bulge: 0 },
        { x: 8, y: 0, bulge: b },
        { x: 10, y: 2, bulge: 0 },
        { x: 10, y: 4, bulge: b },
        { x: 8, y: 6, bulge: 0 },
        { x: 2, y: 6, bulge: b },
        { x: 0, y: 4, bulge: 0 },
        { x: 0, y: 2, bulge: b },
      ],
      true,
    );
    const o = offsetPolyline(rr, -1);
    if (!o) throw new Error();
    expect(o.vertices).toHaveLength(8);
    expectPoint(o.vertices[0], 2, -1);
    expectPoint(o.vertices[1], 8, -1);
    expect(o.vertices[1]!.bulge).toBeCloseTo(b, 12);
    expectPoint(o.vertices[2], 11, 2);
  });
  it('rounded rectangle offset inward by more than the corner radius drops the arcs', () => {
    const b = Math.tan(Math.PI / 8);
    const rr = polylineShape(
      [
        { x: 2, y: 0, bulge: 0 },
        { x: 8, y: 0, bulge: b },
        { x: 10, y: 2, bulge: 0 },
        { x: 10, y: 4, bulge: b },
        { x: 8, y: 6, bulge: 0 },
        { x: 2, y: 6, bulge: b },
        { x: 0, y: 4, bulge: 0 },
        { x: 0, y: 2, bulge: b },
      ],
      true,
    );
    const o = offsetPolyline(rr, 2.5);
    if (!o) throw new Error();
    expect(o.vertices.map((v) => [v.x, v.y, v.bulge])).toEqual([
      [2.5, 2.5, 0],
      [7.5, 2.5, 0],
      [7.5, 3.5, 0],
      [2.5, 3.5, 0],
    ]);
  });
  it('open polyline with a reversal (180° turn) gets a round join', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 0, y: 0.0, bulge: 0 },
      ],
      false,
    );
    const o = offsetPolyline(pl, -1); // right side of the first segment = below
    if (!o) throw new Error();
    expect(o.vertices).toHaveLength(4);
    expectPoint(o.vertices[1], 10, -1);
    expect(o.vertices[1]!.bulge).toBeCloseTo(1, 12); // CCW semicircle around (10,0)
    expectPoint(o.vertices[2], 10, 1);
    expectPoint(o.vertices[3], 0, 1);
  });
  it('open L-shape: concave side trims, convex side extends', () => {
    const L = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 10, y: 10, bulge: 0 },
      ],
      false,
    );
    const inner = offsetPolyline(L, 1);
    expect(inner?.vertices.map((v) => [v.x, v.y])).toEqual([
      [0, 1],
      [9, 1],
      [9, 10],
    ]);
    const outer = offsetPolyline(L, -1);
    expect(outer?.vertices.map((v) => [v.x, v.y])).toEqual([
      [0, -1],
      [11, -1],
      [11, 10],
    ]);
  });
  it('polyline with a CW arc segment: arc radius grows on the left side', () => {
    // CW semicircle from (0,0) to (10,0) through (5,5): center (5,0), r=5.
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: -1 },
        { x: 10, y: 0, bulge: 0 },
      ],
      false,
    );
    const o = offsetPolyline(pl, 1); // left of travel = outside for a CW arc
    if (!o) throw new Error();
    expectPoint(o.vertices[0], -1, 0);
    expectPoint(o.vertices[1], 11, 0);
    const inner = offsetPolyline(pl, -6); // radius 5 − 6 < 0
    expect(inner).toBeNull();
  });
});
