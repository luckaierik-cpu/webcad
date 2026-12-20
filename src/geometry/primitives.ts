import { dimensionPickLines } from './dimension';
import { polylinePrimitives } from './polyline';
import type { AnyShape, Primitive } from './shapes';

/**
 * Decomposes a shape into atomic primitives. A dimension yields its pick lines (dimension and
 * extension lines plus the text outline); callers that need real curves must exclude dimensions.
 */
export function primitivesOf(shape: AnyShape): Primitive[] {
  switch (shape.kind) {
    case 'dimension':
      return dimensionPickLines(shape);
    case 'line':
    case 'circle':
    case 'arc':
      return [shape];
    case 'polyline':
      return polylinePrimitives(shape);
  }
}
