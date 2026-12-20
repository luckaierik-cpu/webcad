import { describe, expect, it } from 'vitest';
import { TAU, angleOf, ccwSweep, degToRad, isAngleInCcwRange, normalizeAngle, radToDeg } from './angle';
import { vec } from './vec';

describe('angle', () => {
  it('normalizeAngle maps into [0, 2π)', () => {
    expect(normalizeAngle(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2);
    expect(normalizeAngle(TAU)).toBe(0);
    expect(normalizeAngle(5 * TAU + 1)).toBeCloseTo(1);
  });
  it('angleOf', () => {
    expect(angleOf(vec(0, -1))).toBeCloseTo((3 * Math.PI) / 2);
    expect(angleOf(vec(-1, 0))).toBeCloseTo(Math.PI);
  });
  it('degree conversion', () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI);
    expect(radToDeg(Math.PI / 2)).toBeCloseTo(90);
  });
  it('ccwSweep including wrap over 0', () => {
    expect(ccwSweep(degToRad(350), degToRad(10))).toBeCloseTo(degToRad(20));
    expect(ccwSweep(1, 1)).toBe(TAU);
  });
  it('isAngleInCcwRange across 0/2π', () => {
    expect(isAngleInCcwRange(0, degToRad(350), degToRad(10))).toBe(true);
    expect(isAngleInCcwRange(degToRad(180), degToRad(350), degToRad(10))).toBe(false);
    expect(isAngleInCcwRange(degToRad(10), degToRad(350), degToRad(10))).toBe(true);
    expect(isAngleInCcwRange(degToRad(10.001), degToRad(350), degToRad(10))).toBe(false);
  });
});
