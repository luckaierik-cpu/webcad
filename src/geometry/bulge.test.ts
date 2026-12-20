import { describe, expect, it } from 'vitest';
import { arcMidPoint, arcSweep } from './arc';
import { bulgeFromSweep, bulgeToArc } from './bulge';
import { expectPoint } from './testutil';
import { vec } from './vec';

describe('bulge', () => {
  it('semicircle CCW (bulge 1)', () => {
    const r = bulgeToArc(vec(0, 0), vec(2, 0), 1)!;
    expect(r.reversed).toBe(false);
    expectPoint(r.arc.center, 1, 0);
    expect(r.arc.r).toBeCloseTo(1);
    // CCW from (0,0) to (2,0) around (1,0) passes below.
    expectPoint(arcMidPoint(r.arc), 1, -1);
  });
  it('quarter arc CW (negative bulge)', () => {
    const b = bulgeFromSweep(Math.PI / 2, false);
    const r = bulgeToArc(vec(0, 0), vec(5, 5), b)!;
    expect(r.reversed).toBe(true);
    expect(arcSweep(r.arc)).toBeCloseTo(Math.PI / 2);
    expect(r.arc.r).toBeCloseTo(5);
    expectPoint(r.arc.center, 5, 0);
  });
  it('arc larger than 180°', () => {
    const r = bulgeToArc(vec(0, 0), vec(2, 0), Math.tan((1.5 * Math.PI) / 4))!;
    expect(arcSweep(r.arc)).toBeCloseTo(1.5 * Math.PI);
  });
  it('zero bulge or zero chord gives null', () => {
    expect(bulgeToArc(vec(0, 0), vec(1, 0), 0)).toBeNull();
    expect(bulgeToArc(vec(1, 1), vec(1, 1), 1)).toBeNull();
  });
});
