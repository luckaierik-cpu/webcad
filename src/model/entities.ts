import type { AnyShape, ArcShape, CircleShape, DimensionShape, LineShape, PolylineShape, TextShape } from '../geometry/shapes';

export type EntityId = string;
export type LayerId = string;

interface EntityMeta {
  readonly id: EntityId;
  readonly layerId: LayerId;
}

export type LineEntity = LineShape & EntityMeta;
export type CircleEntity = CircleShape & EntityMeta;
export type ArcEntity = ArcShape & EntityMeta;
export type PolylineEntity = PolylineShape & EntityMeta;
export type DimensionEntity = DimensionShape & EntityMeta;
export type TextEntity = TextShape & EntityMeta;

/** Curve entities (everything except annotations). */
export type CurveEntity = LineEntity | CircleEntity | ArcEntity | PolylineEntity;
/** Immutable drawing entity: a geometric shape plus identity and layer. */
export type Entity = CurveEntity | DimensionEntity | TextEntity;
export type EntityKind = Entity['kind'];

/** Attaches identity and layer to a shape. */
export function makeEntity<S extends AnyShape>(shape: S, id: EntityId, layerId: LayerId): S & EntityMeta {
  return { ...shape, id, layerId };
}

/** Strips identity, leaving the pure shape. */
export function shapeOf(e: Entity): AnyShape {
  const { id: _id, layerId: _layer, ...shape } = e;
  return shape as AnyShape;
}
