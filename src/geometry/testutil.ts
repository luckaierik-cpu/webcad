import { expect } from 'vitest';
import type { Vec2 } from './vec';

/** Asserts point equality within tolerance (test helper, not used by production code). */
export function expectPoint(actual: Vec2 | undefined | null, x: number, y: number, digits = 9): void {
  expect(actual).toBeTruthy();
  expect(actual!.x).toBeCloseTo(x, digits);
  expect(actual!.y).toBeCloseTo(y, digits);
}

/** Sorts points lexicographically for order-independent comparisons. */
export const sortPoints = (pts: readonly Vec2[]): Vec2[] => [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
