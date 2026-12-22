import { bboxExpand, bboxIntersects, bboxOfShape, type BBox } from '../geometry/bbox';
import { distanceToShape } from '../geometry/closest';
import { isCurve } from '../geometry/shapes';
import { shapeCrossesRect, shapeInsideRect } from '../geometry/rect';
import type { Vec2 } from '../geometry/vec';
import type { ReadonlyDocument } from './document';
import type { Entity, EntityId } from './entities';

/** Entities on visible layers (drawn and usable as snap targets / cutting edges). */
export function isVisible(doc: ReadonlyDocument, e: Entity): boolean {
  return doc.layer(e.layerId)?.visible ?? true;
}

/** Entities that may be selected and modified: on a visible, unlocked layer. */
export function isEditable(doc: ReadonlyDocument, e: Entity): boolean {
  const l = doc.layer(e.layerId);
  return !l || (l.visible && !l.locked);
}

export function visibleEntities(doc: ReadonlyDocument): Entity[] {
  return [...doc.entities()].filter((e) => isVisible(doc, e));
}

/** Nearest editable entity within tol of p (world units), optionally filtered. */
export function entityAt(
  doc: ReadonlyDocument,
  p: Vec2,
  tol: number,
  filter: (e: Entity) => boolean = () => true,
): Entity | null {
  const probe: BBox = bboxExpand({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }, tol);
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const e of doc.entities()) {
    if (!isEditable(doc, e) || !filter(e)) continue;
    if (!bboxIntersects(bboxOfShape(e), probe)) continue;
    const near = distanceToShape(p, e);
    // A text is hit anywhere in its box: it must not hide the curves drawn over it.
    const d = !isCurve(e) && near === 0 ? tol : near;
    if (d <= tol && d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

/** Editable entities inside (window) or inside/crossing (crossing) the rectangle. */
export function entitiesInRect(doc: ReadonlyDocument, rect: BBox, crossing: boolean): EntityId[] {
  const out: EntityId[] = [];
  for (const e of doc.entities()) {
    if (!isEditable(doc, e)) continue;
    if (crossing ? shapeCrossesRect(e, rect) : shapeInsideRect(e, rect)) out.push(e.id);
  }
  return out;
}
