import { describe, expect, it } from 'vitest';
import { closestPointOnPrimitive, closestPointOnShape, distanceToShape, footOnLine, perpendicularPoints } from './closest';
import { arcShape, circleShape, lineShape, polylineShape } from './shapes';
import { expectPoint, sortPoints } from './testutil';
import { vec } from './vec';

describe('footOnLine', () => {
  it('projects onto infinite line', () => {
    expectPoint(footOnLine(vec(20, 5), vec(0, 0), vec(10, 0)), 20, 0);
  });
  it('degenerate line returns its point', () => {
    expectPoint(footOnLine(vec(3, 3), vec(1, 1), vec(1, 1)), 1, 1);
  });
});

describe('closestPointOnPrimitive', () => {
  it('clamps on segment', () => {
    expectPoint(closestPointOnPrimitive(vec(20, 5), lineShape(vec(0, 0), vec(10, 0))), 10, 0);
    expectPoint(closestPointOnPrimitive(vec(4, 5), lineShape(vec(0, 0), vec(10, 0))), 4, 0);
  });
  it('circle, including the center', () => {
    expectPoint(closestPointOnPrimitive(vec(0, 10), circleShape(vec(0, 0), 5)), 0, 5);
    expect(closestPointOnPrimitive(vec(0, 0), circleShape(vec(0, 0), 5))).toBeTruthy();
  });
  it('arc picks nearest endpoint outside range', () => {
    const arc = arcShape(vec(0, 0), 5, 0, Math.PI / 2);
    expectPoint(closestPointOnPrimitive(vec(1, 1), arc), 5 * Math.SQRT1_2, 5 * Math.SQRT1_2);
    expectPoint(closestPointOnPrimitive(vec(1, -10), arc), 5, 0);
  });
});

describe('closestPointOnShape / distanceToShape', () => {
  it('polyline', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 10, y: 10, bulge: 0 },
      ],
      false,
    );
    expect(distanceToShape(vec(12, 5), pl)).toBeCloseTo(2);
    expectPoint(closestPointOnShape(vec(12, 5), pl)!.point, 10, 5);
  });
  it('empty polyline has infinite distance', () => {
    expect(distanceToShape(vec(0, 0), polylineShape([], false))).toBe(Infinity);
  });
});

describe('perpendicularPoints', () => {
  it('line: foot inside and outside segment', () => {
    expectPoint(perpendicularPoints(vec(5, 7), lineShape(vec(0, 0), vec(10, 0)))[0], 5, 0);
    expect(perpendicularPoints(vec(15, 7), lineShape(vec(0, 0), vec(10, 0)))).toHaveLength(0);
  });
  it('circle gives near and far points; none from center', () => {
    const r = sortPoints(perpendicularPoints(vec(10, 0), circleShape(vec(0, 0), 5)));
    expectPoint(r[0], -5, 0);
    expectPoint(r[1], 5, 0);
    expect(perpendicularPoints(vec(0, 0), circleShape(vec(0, 0), 5))).toHaveLength(0);
  });
  it('arc filters to extent', () => {
    const r = perpendicularPoints(vec(10, 0), arcShape(vec(0, 0), 5, -Math.PI / 4, Math.PI / 4));
    expect(r).toHaveLength(1);
    expectPoint(r[0], 5, 0);
  });
});
