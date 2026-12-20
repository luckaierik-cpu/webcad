import { describe, expect, it } from 'vitest';
import { EMPTY_BBOX, bboxContains, bboxIntersects, bboxOfShape, bboxUnion, isEmptyBBox } from './bbox';
import { arcShape, circleShape, lineShape, polylineShape } from './shapes';

describe('bbox', () => {
  it('line and circle', () => {
    expect(bboxOfShape(lineShape({ x: 5, y: 1 }, { x: -1, y: 3 }))).toEqual({ minX: -1, minY: 1, maxX: 5, maxY: 3 });
    expect(bboxOfShape(circleShape({ x: 0, y: 0 }, 2))).toEqual({ minX: -2, minY: -2, maxX: 2, maxY: 2 });
  });
  it('arc includes quadrant points within range only', () => {
    const b = bboxOfShape(arcShape({ x: 0, y: 0 }, 1, 0, Math.PI / 2));
    expect(b.minX).toBeCloseTo(0);
    expect(b.maxX).toBeCloseTo(1);
    expect(b.maxY).toBeCloseTo(1);
    const across = bboxOfShape(arcShape({ x: 0, y: 0 }, 1, (7 * Math.PI) / 4, Math.PI / 4));
    expect(across.maxX).toBeCloseTo(1);
    expect(across.minX).toBeCloseTo(Math.SQRT1_2);
  });
  it('polyline with bulge includes the arc extent', () => {
    const b = bboxOfShape(
      polylineShape(
        [
          { x: 0, y: 0, bulge: 1 },
          { x: 2, y: 0, bulge: 0 },
        ],
        false,
      ),
    );
    expect(b.minY).toBeCloseTo(-1);
  });
  it('union, intersects, contains, empty', () => {
    const a = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    const b = { minX: 2, minY: 2, maxX: 3, maxY: 3 };
    expect(bboxIntersects(a, b)).toBe(false);
    expect(bboxContains(bboxUnion(a, b), a)).toBe(true);
    expect(isEmptyBBox(EMPTY_BBOX)).toBe(true);
    expect(isEmptyBBox(bboxUnion(EMPTY_BBOX, a))).toBe(false);
  });
});
