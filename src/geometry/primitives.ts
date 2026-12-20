import { polylinePrimitives } from './polyline';
import type { Primitive, Shape } from './shapes';

/** Decomposes any shape into atomic primitives. */
export function primitivesOf(shape: Shape): Primitive[] {
  switch (shape.kind) {
    case 'line':
    case 'circle':
    case 'arc':
      return [shape];
    case 'polyline':
      return polylinePrimitives(shape);
  }
}
