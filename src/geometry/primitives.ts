import { dimensionPickLines } from './dimension';
import { polylinePrimitives } from './polyline';
import type { AnyShape, Primitive } from './shapes';
import { textOutline } from './text';

/**
 * Decomposes a shape into atomic primitives. A dimension yields its pick lines (dimension and
 * extension lines plus the text outline), a text the outline of its box; callers that need real curves
 * must exclude both (isCurve).
 */
export function primitivesOf(shape: AnyShape): Primitive[] {
  switch (shape.kind) {
    case 'dimension':
      return dimensionPickLines(shape);
    case 'text':
      return textOutline(shape);
    case 'line':
    case 'circle':
    case 'arc':
      return [shape];
    case 'polyline':
      return polylinePrimitives(shape);
  }
}
