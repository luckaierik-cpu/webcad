import { describe, expect, it } from 'vitest';
import { arcShape, circleShape } from './shapes';
import { tangentPointsFromPoint, tangentPointsOnCurve } from './tangent';
import { expectPoint, sortPoints } from './testutil';
import { distance, dot, sub, vec } from './vec';

describe('tangentPointsFromPoint', () => {
  it('outside point gives two tangent points perpendicular to the radius', () => {
    const p = vec(10, 0);
    const c = vec(0, 0);
    const pts = sortPoints(tangentPointsFromPoint(p, c, 5));
    expect(pts).toHaveLength(2);
    for (const t of pts) {
      expect(distance(t, c)).toBeCloseTo(5);
      expect(dot(sub(t, c), sub(p, t))).toBeCloseTo(0);
    }
    expectPoint(pts[0], 2.5, -5 * Math.sin(Math.PI / 3));
  });
  it('point on circle gives one point', () => {
    const r = tangentPointsFromPoint(vec(0, 5), vec(0, 0), 5);
    expect(r).toHaveLength(1);
    expectPoint(r[0], 0, 5);
  });
  it('inside point gives none', () => {
    expect(tangentPointsFromPoint(vec(1, 0), vec(0, 0), 5)).toHaveLength(0);
  });
});

describe('tangentPointsOnCurve', () => {
  it('circle: two tangent points from an outside point', () => {
    expect(tangentPointsOnCurve(vec(10, 0), circleShape(vec(0, 0), 5))).toHaveLength(2);
  });
  it('point on or inside the circle: none (no tangent line, no zero-length snap)', () => {
    expect(tangentPointsOnCurve(vec(5, 0), circleShape(vec(0, 0), 5))).toHaveLength(0);
    expect(tangentPointsOnCurve(vec(1, 0), circleShape(vec(0, 0), 5))).toHaveLength(0);
  });
  it('arc keeps only the tangent point on its range', () => {
    // Tangent points from (10,0) on r=5 lie at ±60°; the upper half arc keeps +60° only.
    const pts = tangentPointsOnCurve(vec(10, 0), arcShape(vec(0, 0), 5, 0, Math.PI));
    expect(pts).toHaveLength(1);
    expectPoint(pts[0], 2.5, 5 * Math.sin(Math.PI / 3));
  });
  it('arc crossing 0/2π (−90°…+90°) keeps both points from the right', () => {
    expect(tangentPointsOnCurve(vec(10, 0), arcShape(vec(0, 0), 5, (3 * Math.PI) / 2, Math.PI / 2))).toHaveLength(2);
  });
  it('arc on the far side: none', () => {
    expect(tangentPointsOnCurve(vec(10, 0), arcShape(vec(0, 0), 5, (2 * Math.PI) / 3, (4 * Math.PI) / 3))).toHaveLength(0);
  });
});
