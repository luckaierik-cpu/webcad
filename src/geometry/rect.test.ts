import { describe, expect, it } from 'vitest';
import { rectFromCorners, shapeCrossesRect, shapeInsideRect } from './rect';
import { arcShape, circleShape, lineShape } from './shapes';
import { vec } from './vec';

const r = rectFromCorners(vec(10, 10), vec(0, 0));

describe('window/crossing selection', () => {
  it('normalizes corners given in any order', () => {
    expect(r).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 10 });
  });
  it('window selects only shapes fully inside (boundary inclusive)', () => {
    expect(shapeInsideRect(lineShape(vec(1, 1), vec(9, 9)), r)).toBe(true);
    expect(shapeInsideRect(lineShape(vec(0, 0), vec(10, 10)), r)).toBe(true);
    expect(shapeInsideRect(lineShape(vec(5, 5), vec(15, 5)), r)).toBe(false);
  });
  it('crossing selects shapes inside or crossing an edge', () => {
    expect(shapeCrossesRect(lineShape(vec(5, 5), vec(15, 5)), r)).toBe(true);
    expect(shapeCrossesRect(lineShape(vec(-5, 5), vec(15, 5)), r)).toBe(true); // passes through
    expect(shapeCrossesRect(lineShape(vec(11, 0), vec(11, 10)), r)).toBe(false);
  });
  it('crossing: a shape touching the boundary only at one point counts', () => {
    expect(shapeCrossesRect(lineShape(vec(10, 5), vec(20, 5)), r)).toBe(true);
  });
  it('crossing: a circle enclosing the whole window is not selected', () => {
    expect(shapeCrossesRect(circleShape(vec(5, 5), 50), r)).toBe(false);
  });
  it('crossing: an arc whose bbox overlaps but whose curve misses the window is not selected', () => {
    // Quarter arc around (20,20), radius 12: bbox reaches x,y = 8..20 but the curve stays outside.
    expect(shapeCrossesRect(arcShape(vec(20, 20), 12, Math.PI, (3 * Math.PI) / 2), r)).toBe(false);
  });
});
