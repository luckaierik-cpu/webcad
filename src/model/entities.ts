import type { ArcShape, CircleShape, LineShape, PolylineShape, Shape } from '../geometry/shapes';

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

/** Immutable drawing entity: a geometric shape plus identity and layer. */
export type Entity = LineEntity | CircleEntity | ArcEntity | PolylineEntity;
export type EntityKind = Entity['kind'];

/** Attaches identity and layer to a shape. */
export function makeEntity<S extends Shape>(shape: S, id: EntityId, layerId: LayerId): S & EntityMeta {
  return { ...shape, id, layerId };
}

/** Strips identity, leaving the pure shape. */
export function shapeOf(e: Entity): Shape {
  const { id: _id, layerId: _layer, ...shape } = e;
  return shape as Shape;
}
