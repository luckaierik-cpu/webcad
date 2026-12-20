import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcStartPoint } from './arc';
import { cleanVertices, paramOf, paramRange, partialBulge, pointAt, shapeEnds, subShape } from './curve';
import { arcShape, circleShape, lineShape, polylineShape } from './shapes';
import { expectPoint } from './testutil';
import { vec } from './vec';

const square = polylineShape(
  [
    { x: 0, y: 0, bulge: 0 },
    { x: 10, y: 0, bulge: 0 },
    { x: 10, y: 10, bulge: 0 },
    { x: 0, y: 10, bulge: 0 },
  ],
  true,
);
// Open polyline: line (0,0)→(10,0), then CCW semicircle (10,0)→(10,10) bulging to the right.
const hook = polylineShape(
  [
    { x: 0, y: 0, bulge: 0 },
    { x: 10, y: 0, bulge: 1 },
    { x: 10, y: 10, bulge: 0 },
  ],
  false,
);

describe('curve parametrization', () => {
  it('ranges', () => {
    expect(paramRange(lineShape(vec(0, 0), vec(1, 0)))).toEqual({ max: 1, cyclic: false });
    expect(paramRange(circleShape(vec(0, 0), 1))).toEqual({ max: 1, cyclic: true });
    expect(paramRange(square)).toEqual({ max: 4, cyclic: true });
    expect(paramRange(hook)).toEqual({ max: 2, cyclic: false });
  });
  it('line param is clamped and round-trips', () => {
    const l = lineShape(vec(0, 0), vec(10, 0));
    expect(paramOf(l, vec(2.5, 3))).toBeCloseTo(0.25);
    expect(paramOf(l, vec(-5, 0))).toBe(0);
    expectPoint(pointAt(l, 0.25), 2.5, 0);
  });
  it('arc param across 0/2π; points in the gap map to the nearer end', () => {
    const a = arcShape(vec(0, 0), 1, (3 * Math.PI) / 2, Math.PI / 2); // right half, through angle 0
    expect(paramOf(a, vec(1, 0))).toBeCloseTo(0.5);
    expect(paramOf(a, vec(-1, -0.1))).toBe(0); // gap, nearer to start (-90°)
    expect(paramOf(a, vec(-1, 0.1))).toBe(1);
  });
  it('polyline param follows arc segments in travel direction', () => {
    expect(paramOf(hook, vec(5, 0))).toBeCloseTo(0.5);
    expect(paramOf(hook, vec(15, 5))).toBeCloseTo(1.5); // apex of the semicircle
    expectPoint(pointAt(hook, 1.5), 15, 5);
  });
  it('closed polyline param wraps at the seam', () => {
    expect(paramOf(square, vec(0, 5))).toBeCloseTo(3.5);
    expect(paramOf(square, vec(0, 0))).toBeCloseTo(0);
  });
});

describe('subShape', () => {
  it('circle sub wraps through angle 0', () => {
    const c = circleShape(vec(0, 0), 2);
    const a = subShape(c, 0.75, 0.25);
    if (a.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(a), 0, -2);
    expectPoint(arcEndPoint(a), 0, 2);
  });
  it('polyline sub splits an arc segment with a partial bulge', () => {
    const s = subShape(hook, 0.5, 1.5);
    if (s.kind !== 'polyline') throw new Error();
    expect(s.vertices).toHaveLength(3);
    expectPoint(s.vertices[0], 5, 0);
    expect(s.vertices[1]!.bulge).toBeCloseTo(Math.tan(Math.PI / 8), 12);
    expectPoint(s.vertices[2], 15, 5);
  });
  it('closed polyline sub wraps and yields an open polyline', () => {
    const s = subShape(square, 3.5, 0.5);
    if (s.kind !== 'polyline') throw new Error();
    expect(s.closed).toBe(false);
    expect(s.vertices.map((v) => [v.x, v.y])).toEqual([
      [0, 5],
      [0, 0],
      [5, 0],
    ]);
  });
  it('shapeEnds is null for cyclic shapes', () => {
    expect(shapeEnds(square)).toBeNull();
    expect(shapeEnds(lineShape(vec(1, 1), vec(2, 2)))).toEqual([vec(1, 1), vec(2, 2)]);
  });
});

describe('helpers', () => {
  it('partialBulge halves the included angle', () => {
    expect(partialBulge(1, 0.5)).toBeCloseTo(Math.tan(Math.PI / 8), 12);
    expect(partialBulge(0, 0.5)).toBe(0);
  });
  it('cleanVertices drops zero-length segments', () => {
    const v = cleanVertices(
      [
        { x: 0, y: 0, bulge: 0.3 },
        { x: 0, y: 0, bulge: 0 },
        { x: 1, y: 0, bulge: 0 },
        { x: 1, y: 0, bulge: 0 },
      ],
      false,
    );
    expect(v).toEqual([
      { x: 0, y: 0, bulge: 0 },
      { x: 1, y: 0, bulge: 0 },
    ]);
  });
});
