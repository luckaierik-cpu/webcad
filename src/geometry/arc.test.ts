import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcFrom3Points, arcFromStartCenterEnd, arcLength, arcMidPoint, arcStartPoint, circumcenter } from './arc';
import { expectPoint } from './testutil';
import { vec } from './vec';

describe('arc', () => {
  it('circumcenter of right triangle', () => {
    expectPoint(circumcenter(vec(0, 0), vec(2, 0), vec(0, 2)), 1, 1);
  });
  it('circumcenter null for collinear and coincident points', () => {
    expect(circumcenter(vec(0, 0), vec(1, 1), vec(2, 2))).toBeNull();
    expect(circumcenter(vec(0, 0), vec(0, 0), vec(2, 2))).toBeNull();
  });
  it('arcFrom3Points CCW keeps start/end', () => {
    const a = arcFrom3Points(vec(1, 0), vec(0, 1), vec(-1, 0))!;
    expectPoint(a.center, 0, 0);
    expect(a.r).toBeCloseTo(1);
    expectPoint(arcStartPoint(a), 1, 0);
    expectPoint(arcEndPoint(a), -1, 0);
    expectPoint(arcMidPoint(a), 0, 1);
  });
  it('arcFrom3Points CW is stored as reversed CCW arc', () => {
    const a = arcFrom3Points(vec(-1, 0), vec(0, 1), vec(1, 0))!;
    expectPoint(arcStartPoint(a), 1, 0);
    expectPoint(arcEndPoint(a), -1, 0);
    expectPoint(arcMidPoint(a), 0, 1);
  });
  it('arcFrom3Points large arc through point below', () => {
    const a = arcFrom3Points(vec(1, 0), vec(0, -1), vec(0, 1))!;
    expectPoint(arcMidPoint(a), -Math.SQRT1_2, -Math.SQRT1_2);
    expect(arcLength(a)).toBeCloseTo((3 * Math.PI) / 2);
  });
  it('arcFromStartCenterEnd', () => {
    const a = arcFromStartCenterEnd(vec(10, 0), vec(0, 0), vec(0, 5))!;
    expect(a.r).toBe(10);
    expectPoint(arcEndPoint(a), 0, 10);
    expect(arcFromStartCenterEnd(vec(0, 0), vec(0, 0), vec(1, 1))).toBeNull();
  });
});
