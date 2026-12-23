import { EMPTY_BBOX, bboxOfShape, bboxUnion, type BBox } from '../geometry/bbox';
import { EMPTY_CAM, type CamData } from './cam';
import type { Entity, EntityId, LayerId } from './entities';
import { defaultLayer, DEFAULT_LAYER_ID, type Layer } from './layer';

/** Complete content of a drawing (used to open, import and start a new drawing). */
export interface DocumentSnapshot {
  readonly layers: readonly Layer[];
  readonly entities: readonly Entity[];
  readonly currentLayerId: LayerId;
  readonly cam: CamData;
}

/** Read-only view of a drawing, handed to tools, renderers and UI. */
export interface ReadonlyDocument {
  /** Increments on every change; cheap change detection for renderers. */
  readonly revision: number;
  readonly currentLayerId: LayerId;
  /** Stock, datum, tools and operations for the TNC 640. */
  readonly cam: CamData;
  entities(): Iterable<Entity>;
  entity(id: EntityId): Entity | undefined;
  entityCount(): number;
  layers(): readonly Layer[];
  layer(id: LayerId): Layer | undefined;
  extents(): BBox;
  allocId(): EntityId;
  allocLayerId(): LayerId;
  snapshot(): DocumentSnapshot;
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
  setCam(cam: CamData): void;
  /** Replaces the whole content (layers must include layer 0 and the current layer). */
  replaceContent(s: DocumentSnapshot): void;
}

/** Numeric part of a generated id such as "e1z" (prefix + base36), or 0 for foreign ids. */
function generatedNumber(id: string, prefix: string): number {
  if (!id.startsWith(prefix)) return 0;
  const rest = id.slice(prefix.length);
  return /^[0-9a-z]+$/.test(rest) ? parseInt(rest, 36) : 0;
}

export class CadDocument implements MutableDocument {
  private readonly entityMap = new Map<EntityId, Entity>();
  private layerList: Layer[] = [defaultLayer()];
  private listeners = new Set<() => void>();
  private nextId = 1;
  private nextLayerId = 1;
  revision = 0;
  currentLayerId: LayerId = DEFAULT_LAYER_ID;
  cam: CamData = EMPTY_CAM;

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
  snapshot(): DocumentSnapshot {
    return { layers: this.layerList, entities: [...this.entityMap.values()], currentLayerId: this.currentLayerId, cam: this.cam };
  }
  /** Allocates a fresh entity id (not reused after undo, never equal to a loaded id). */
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
    this.reserveIds(e.id, null);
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
    this.reserveIds(null, layer.id);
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

  setCam(cam: CamData): void {
    this.cam = cam;
    this.touch();
  }

  replaceContent(s: DocumentSnapshot): void {
    if (!s.layers.some((l) => l.id === DEFAULT_LAYER_ID)) throw new Error('Layer 0 missing');
    if (!s.layers.some((l) => l.id === s.currentLayerId)) throw new Error(`Unknown layer ${s.currentLayerId}`);
    this.entityMap.clear();
    for (const e of s.entities) {
      if (this.entityMap.has(e.id)) throw new Error(`Duplicate entity id ${e.id}`);
      this.entityMap.set(e.id, e);
      this.reserveIds(e.id, null);
    }
    this.layerList = [...s.layers];
    for (const l of s.layers) this.reserveIds(null, l.id);
    this.currentLayerId = s.currentLayerId;
    this.cam = s.cam;
    this.touch();
  }

  /** Keeps the id counters ahead of ids that entered the document (loaded files, redo). */
  private reserveIds(entityId: EntityId | null, layerId: LayerId | null): void {
    if (entityId !== null) this.nextId = Math.max(this.nextId, generatedNumber(entityId, 'e') + 1);
    if (layerId !== null) this.nextLayerId = Math.max(this.nextLayerId, generatedNumber(layerId, 'l') + 1);
  }

  private touch(): void {
    this.revision++;
    for (const l of this.listeners) l();
  }
}
