import { describe, expect, it } from 'vitest';
import { expectPoint } from './testutil';
import { add, cross, distance, dot, normalize, perp, pointsEqual, rotateAround, sub, vec } from './vec';

describe('vec', () => {
  it('basic arithmetic', () => {
    expectPoint(add(vec(1, 2), vec(3, 4)), 4, 6);
    expectPoint(sub(vec(1, 2), vec(3, 4)), -2, -2);
    expect(dot(vec(1, 2), vec(3, 4))).toBe(11);
    expect(cross(vec(1, 0), vec(0, 1))).toBe(1);
    expect(distance(vec(0, 0), vec(3, 4))).toBe(5);
    expectPoint(perp(vec(1, 0)), 0, 1);
  });
  it('normalize returns null for zero vector', () => {
    expect(normalize(vec(0, 0))).toBeNull();
    expectPoint(normalize(vec(0, 5)), 0, 1);
  });
  it('rotateAround', () => {
    expectPoint(rotateAround(vec(2, 1), vec(1, 1), Math.PI / 2), 1, 2);
  });
  it('pointsEqual uses tolerance', () => {
    expect(pointsEqual(vec(0, 0), vec(1e-7, 0))).toBe(true);
    expect(pointsEqual(vec(0, 0), vec(1e-3, 0))).toBe(false);
  });
});
