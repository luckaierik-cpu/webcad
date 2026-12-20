import { describe, expect, it } from 'vitest';
import {
  circleCircleIntersection,
  dedupePoints,
  intersectPrimitives,
  intersectShapes,
  lineCircleIntersection,
  lineLineIntersection,
  selfIntersections,
} from './intersect';
import { arcShape, circleShape, lineShape, polylineShape } from './shapes';
import { expectPoint, sortPoints } from './testutil';
import { vec } from './vec';

describe('lineLineIntersection', () => {
  it('crossing lines', () => {
    const h = lineLineIntersection(vec(0, 0), vec(10, 10), vec(0, 10), vec(10, 0))!;
    expectPoint(h.p, 5, 5);
    expect(h.t).toBeCloseTo(0.5);
    expect(h.u).toBeCloseTo(0.5);
  });
  it('parameters outside segments for infinite lines', () => {
    const h = lineLineIntersection(vec(0, 0), vec(1, 0), vec(5, 1), vec(5, 2))!;
    expectPoint(h.p, 5, 0);
    expect(h.t).toBeCloseTo(5);
    expect(h.u).toBeCloseTo(-1);
  });
  it('parallel and collinear return null', () => {
    expect(lineLineIntersection(vec(0, 0), vec(1, 0), vec(0, 1), vec(1, 1))).toBeNull();
    expect(lineLineIntersection(vec(0, 0), vec(1, 0), vec(2, 0), vec(3, 0))).toBeNull();
  });
  it('degenerate line returns null', () => {
    expect(lineLineIntersection(vec(0, 0), vec(0, 0), vec(0, 1), vec(1, 1))).toBeNull();
  });
  it('works far from origin', () => {
    const o = 1e6;
    const h = lineLineIntersection(vec(o, o), vec(o + 10, o + 10), vec(o, o + 10), vec(o + 10, o))!;
    expectPoint(h.p, o + 5, o + 5, 6);
  });
});

describe('lineCircleIntersection', () => {
  it('secant', () => {
    const r = lineCircleIntersection(vec(-10, 0), vec(10, 0), vec(0, 0), 5);
    expect(r).toHaveLength(2);
    expectPoint(sortPoints(r.map((h) => h.p))[0], -5, 0);
  });
  it('tangent gives one point', () => {
    const r = lineCircleIntersection(vec(-10, 5), vec(10, 5), vec(0, 0), 5);
    expect(r).toHaveLength(1);
    expectPoint(r[0]!.p, 0, 5);
  });
  it('miss', () => {
    expect(lineCircleIntersection(vec(-10, 6), vec(10, 6), vec(0, 0), 5)).toHaveLength(0);
  });
});

describe('circleCircleIntersection', () => {
  it('two points', () => {
    const r = sortPoints(circleCircleIntersection(vec(0, 0), 5, vec(8, 0), 5));
    expect(r).toHaveLength(2);
    expectPoint(r[0], 4, -3);
    expectPoint(r[1], 4, 3);
  });
  it('external and internal tangency', () => {
    expect(circleCircleIntersection(vec(0, 0), 5, vec(10, 0), 5)).toHaveLength(1);
    const r = circleCircleIntersection(vec(0, 0), 5, vec(2, 0), 3);
    expect(r).toHaveLength(1);
    expectPoint(r[0], 5, 0);
  });
  it('separate, contained and concentric', () => {
    expect(circleCircleIntersection(vec(0, 0), 1, vec(10, 0), 1)).toHaveLength(0);
    expect(circleCircleIntersection(vec(0, 0), 10, vec(1, 0), 1)).toHaveLength(0);
    expect(circleCircleIntersection(vec(0, 0), 5, vec(0, 0), 5)).toHaveLength(0);
  });
});

describe('intersectPrimitives (bounded)', () => {
  it('segments that do not reach each other', () => {
    expect(intersectPrimitives(lineShape(vec(0, 0), vec(1, 0)), lineShape(vec(5, -1), vec(5, 1)))).toHaveLength(0);
  });
  it('segments touching at endpoints', () => {
    const r = intersectPrimitives(lineShape(vec(0, 0), vec(10, 0)), lineShape(vec(10, 0), vec(10, 10)));
    expect(r).toHaveLength(1);
    expectPoint(r[0], 10, 0);
  });
  it('line vs arc filters by arc extent', () => {
    // Upper half-circle radius 5.
    const arc = arcShape(vec(0, 0), 5, 0, Math.PI);
    const r = intersectPrimitives(lineShape(vec(0, -10), vec(0, 10)), arc);
    expect(r).toHaveLength(1);
    expectPoint(r[0], 0, 5);
  });
  it('arc across 0° vs line', () => {
    const arc = arcShape(vec(0, 0), 5, (3 * Math.PI) / 2, Math.PI / 2); // right half
    const r = intersectPrimitives(lineShape(vec(-10, 0), vec(10, 0)), arc);
    expect(r).toHaveLength(1);
    expectPoint(r[0], 5, 0);
  });
  it('arc vs circle', () => {
    const r = intersectPrimitives(arcShape(vec(0, 0), 5, 0, Math.PI), circleShape(vec(8, 0), 5));
    expect(r).toHaveLength(1);
    expectPoint(r[0], 4, 3);
  });
});

describe('intersectShapes', () => {
  it('rectangle polyline vs diagonal line', () => {
    const rect = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 10, y: 10, bulge: 0 },
        { x: 0, y: 10, bulge: 0 },
      ],
      true,
    );
    const r = sortPoints(intersectShapes(rect, lineShape(vec(-5, 5), vec(15, 5))));
    expect(r).toHaveLength(2);
    expectPoint(r[0], 0, 5);
    expectPoint(r[1], 10, 5);
  });
  it('line through polyline vertex is reported once', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 10, y: 10, bulge: 0 },
      ],
      false,
    );
    expect(intersectShapes(pl, lineShape(vec(5, -5), vec(15, 5)))).toHaveLength(1);
  });
  it('dedupePoints', () => {
    expect(dedupePoints([vec(0, 0), vec(1e-8, 0), vec(1, 0)])).toHaveLength(2);
  });
  it('selfIntersections of a bow-tie polyline', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 10, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 0, y: 10, bulge: 0 },
      ],
      false,
    );
    const r = selfIntersections(pl);
    expect(r).toHaveLength(1);
    expectPoint(r[0], 5, 5);
  });
});
