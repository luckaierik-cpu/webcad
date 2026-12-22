import { contourContains, findContours } from './contour';
import type { CircleShape, Shape } from './shapes';
import { EPS_POINT, TOL_DIAMETER } from './tolerance';
import { sameCurve } from './trace';

export interface HoleGroup {
  readonly diameter: number;
  /** Indices of the circles in the input. */
  readonly indices: readonly number[];
}

/**
 * Circles grouped by diameter, from the smallest. A circle around other contours that is not inside
 * any contour itself is the outline of a round part, not a hole. A circle drawn twice counts once.
 */
export function findHoles(shapes: readonly Shape[], tol: number = EPS_POINT): HoleGroup[] {
  const contours = findContours(shapes, tol).contours.map((c) => c.shape);
  const isOutline = (c: CircleShape) =>
    contours.some((o) => o !== c && contourContains(c, o, tol)) && !contours.some((o) => o !== c && contourContains(o, c, tol));
  const holes: { index: number; shape: CircleShape }[] = [];
  shapes.forEach((shape, index) => {
    if (shape.kind !== 'circle' || holes.some((h) => sameCurve(h.shape, shape)) || isOutline(shape)) return;
    holes.push({ index, shape });
  });
  const groups: { diameter: number; indices: number[] }[] = [];
  for (const { index, shape } of holes.sort((a, b) => a.shape.r - b.shape.r || a.index - b.index)) {
    const last = groups[groups.length - 1];
    if (last && 2 * shape.r - last.diameter <= TOL_DIAMETER) last.indices.push(index);
    else groups.push({ diameter: 2 * shape.r, indices: [index] });
  }
  return groups.map((g) => ({ ...g, indices: g.indices.sort((a, b) => a - b) }));
}
