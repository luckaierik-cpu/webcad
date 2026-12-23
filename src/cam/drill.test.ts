import { describe, expect, it } from 'vitest';
import { circleShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { holePositions, holeRefs, holeSizes, newDrillOperation } from './drill';

const circle = (id: string, x: number, y: number, r: number) => ({ ...circleShape(vec(x, y), r), id });

describe('drilling operation', () => {
  it('keeps the order and drills concentric circles once', () => {
    const refs = holeRefs([circle('a', 20, 20, 6), circle('b', 180, 20, 6), circle('c', 20, 20, 10), circle('d', 180.0005, 20, 6)]);
    expect(refs.map((h) => h.entityId)).toEqual(['a', 'b']);
    expect(holeRefs([])).toEqual([]);
  });
  it('starts with nothing entered', () => {
    expect(newDrillOperation('o1', 200, [])).toEqual({ id: 'o1', kind: 'drill', cycle: 200, toolId: null, coolant: null, holes: [], q: {} });
  });
  it('gives positions from the program zero', () => {
    const op = newDrillOperation('o1', 200, holeRefs([circle('a', 20, 20, 6), circle('b', 180, 80, 6)]));
    expect(holePositions(op, vec(100, 50))).toEqual([{ x: -80, y: -30 }, { x: 80, y: 30 }]);
  });
  it('groups sizes', () => {
    expect(holeSizes(holeRefs([circle('a', 0, 0, 20), circle('b', 50, 0, 6), circle('c', 90, 0, 6.0001)]))).toEqual([[12, 2], [40, 1]]);
  });
});
