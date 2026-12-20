import { describe, expect, it } from 'vitest';
import { tangentPointsFromPoint } from './tangent';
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
