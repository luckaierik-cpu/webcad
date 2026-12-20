import { EMPTY_BBOX, bboxOfShape, bboxUnion, type BBox } from '../geometry/bbox';
import type { Entity, EntityId, LayerId } from './entities';
import { defaultLayer, DEFAULT_LAYER_ID, type Layer } from './layer';

/** Read-only view of a drawing, handed to tools, renderers and UI. */
export interface ReadonlyDocument {
  /** Increments on every change; cheap change detection for renderers. */
  readonly revision: number;
  readonly currentLayerId: LayerId;
  entities(): Iterable<Entity>;
  entity(id: EntityId): Entity | undefined;
  entityCount(): number;
  layers(): readonly Layer[];
  layer(id: LayerId): Layer | undefined;
  extents(): BBox;
  allocId(): EntityId;
  allocLayerId(): LayerId;
  subscribe(listener: () => void): () => void;
}

/** Mutation API. Only DocCommand implementations may receive this interface. */
export interface MutableDocument extends ReadonlyDocument {
  addEntity(e: Entity): void;
  removeEntity(id: EntityId): Entity | undefined;
  /** Inserts or replaces a layer; a new layer goes to index (default: the end). */
  putLayer(layer: Layer, index?: number): void;
  removeLayer(id: LayerId): void;
  setCurrentLayer(id: LayerId): void;
}

export class CadDocument implements MutableDocument {
  private readonly entityMap = new Map<EntityId, Entity>();
  private layerList: Layer[] = [defaultLayer()];
  private listeners = new Set<() => void>();
  private nextId = 1;
  private nextLayerId = 1;
  revision = 0;
  currentLayerId: LayerId = DEFAULT_LAYER_ID;

  entities(): Iterable<Entity> {
    return this.entityMap.values();
  }
  entity(id: EntityId): Entity | undefined {
    return this.entityMap.get(id);
  }
  entityCount(): number {
    return this.entityMap.size;
  }
  layers(): readonly Layer[] {
    return this.layerList;
  }
  layer(id: LayerId): Layer | undefined {
    return this.layerList.find((l) => l.id === id);
  }
  extents(): BBox {
    let b = EMPTY_BBOX;
    for (const e of this.entityMap.values()) b = bboxUnion(b, bboxOfShape(e));
    return b;
  }
  /** Allocates a fresh entity id (not reused after undo). */
  allocId(): EntityId {
    return `e${(this.nextId++).toString(36)}`;
  }
  /** Allocates a fresh layer id (distinct from user-visible layer names). */
  allocLayerId(): LayerId {
    return `l${(this.nextLayerId++).toString(36)}`;
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  addEntity(e: Entity): void {
    if (this.entityMap.has(e.id)) throw new Error(`Duplicate entity id ${e.id}`);
    this.entityMap.set(e.id, e);
    this.touch();
  }
  removeEntity(id: EntityId): Entity | undefined {
    const e = this.entityMap.get(id);
    if (e) {
      this.entityMap.delete(id);
      this.touch();
    }
    return e;
  }
  putLayer(layer: Layer, index?: number): void {
    const i = this.layerList.findIndex((l) => l.id === layer.id);
    if (i >= 0) this.layerList = this.layerList.map((l, j) => (j === i ? layer : l));
    else {
      const at = index === undefined || index < 0 ? this.layerList.length : Math.min(index, this.layerList.length);
      this.layerList = [...this.layerList.slice(0, at), layer, ...this.layerList.slice(at)];
    }
    this.touch();
  }
  removeLayer(id: LayerId): void {
    if (id === DEFAULT_LAYER_ID) throw new Error('Layer 0 cannot be removed');
    this.layerList = this.layerList.filter((l) => l.id !== id);
    this.touch();
  }
  setCurrentLayer(id: LayerId): void {
    if (!this.layer(id)) throw new Error(`Unknown layer ${id}`);
    this.currentLayerId = id;
    this.touch();
  }

  private touch(): void {
    this.revision++;
    for (const l of this.listeners) l();
  }
}
