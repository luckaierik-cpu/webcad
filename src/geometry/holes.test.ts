import { describe, expect, it } from 'vitest';
import { findHoles } from './holes';
import { circleShape, lineShape, polylineShape } from './shapes';
import { vec } from './vec';

const circle = (x: number, y: number, d: number) => circleShape(vec(x, y), d / 2);
const plate = polylineShape([[0, 0], [100, 0], [100, 50], [0, 50]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0 })), true);

describe('findHoles', () => {
  it('groups by diameter from the smallest, indices in drawing order', () => {
    const s = [circle(50, 25, 40), circle(80, 10, 6), plate, circle(10, 10, 12), circle(10, 40, 6), lineShape(vec(0, 0), vec(5, 5))];
    expect(findHoles(s)).toEqual([
      { diameter: 6, indices: [1, 4] },
      { diameter: 12, indices: [3] },
      { diameter: 40, indices: [0] },
    ]);
  });

  it('rounding noise (e.g. from inches) stays in one group, real sizes do not', () => {
    expect(findHoles([circle(0, 0, 12.7004), circle(20, 0, 12.7), circle(40, 0, 12.71)]).map((g) => g.indices)).toEqual([[0, 1], [2]]);
  });

  it('a round part: its outline is not a hole; concentric holes in it are', () => {
    const s = [circle(0, 0, 100), circle(0, 0, 20), circle(0, 0, 12), circle(30, 0, 8)];
    expect(findHoles(s).map((g) => g.diameter)).toEqual([8, 12, 20]);
    // A counterbore in a plate: both circles are holes.
    expect(findHoles([plate, circle(50, 25, 20), circle(50, 25, 12)]).map((g) => g.diameter)).toEqual([12, 20]);
  });

  it('circles without an outline are holes; duplicates count once; no circles, no groups', () => {
    expect(findHoles([circle(0, 0, 5), circle(20, 0, 5), circle(0, 0, 5)])).toEqual([{ diameter: 5, indices: [0, 1] }]);
    expect(findHoles([plate])).toEqual([]);
    expect(findHoles([])).toEqual([]);
  });
});
