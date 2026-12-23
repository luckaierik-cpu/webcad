import { TOL_DIAMETER } from '../geometry/tolerance';
import { distance, sub, type Vec2 } from '../geometry/vec';
import type { DrillCycle, DrillOperation, HoleRef, OperationId } from '../model/cam';
import type { CircleShape } from '../geometry/shapes';
import type { EntityId } from '../model/entities';

type Circle = CircleShape & { readonly id: EntityId };

/** Holes to drill; concentric circles (or a circle drawn twice) are one position. */
export function holeRefs(circles: readonly Circle[]): readonly HoleRef[] {
  const holes: HoleRef[] = [];
  for (const c of circles) {
    if (holes.some((h) => distance(h.center, c.center) <= TOL_DIAMETER)) continue;
    holes.push({ entityId: c.id, center: c.center, r: c.r });
  }
  return holes;
}

/** New operation without any technological value: the user enters them. */
export const newDrillOperation = (id: OperationId, cycle: DrillCycle, holes: readonly HoleRef[]): DrillOperation => ({
  id,
  kind: 'drill',
  cycle,
  toolId: null,
  coolant: null,
  holes,
  q: {},
});

/** Hole positions from the program zero, in the order of the selection. */
export const holePositions = (op: DrillOperation, datum: Vec2): readonly Vec2[] => op.holes.map((h) => sub(h.center, datum));

/** Holes by diameter for display: [diameter, count], smallest first. */
export function holeSizes(holes: readonly HoleRef[]): readonly (readonly [diameter: number, count: number])[] {
  const sizes: [number, number][] = [];
  for (const h of [...holes].sort((a, b) => a.r - b.r)) {
    const last = sizes[sizes.length - 1];
    if (last && 2 * h.r - last[0] <= TOL_DIAMETER) last[1]++;
    else sizes.push([2 * h.r, 1]);
  }
  return sizes;
}
