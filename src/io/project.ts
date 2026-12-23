import { normalizeAngle } from '../geometry/angle';
import type { DimType, PolyVertex } from '../geometry/shapes';
import {
  CYCLE_PARAMS,
  DRILL_CYCLES,
  EMPTY_CAM,
  type CamData,
  type CamTool,
  type CycleParam,
  type DrillCycle,
  type HoleRef,
  type Operation,
  type Stock,
} from '../model/cam';
import type { DocumentSnapshot } from '../model/document';
import type { Entity } from '../model/entities';
import { DEFAULT_LAYER_ID, type Layer } from '../model/layer';

/** Project file format (PLAN.md 3.10). */
export const PROJECT_FORMAT = 'webcad';
export const PROJECT_VERSION = 2;
export const PROJECT_EXTENSION = '.webcad.json';

export interface ProjectView {
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
}

export interface ProjectData {
  readonly snapshot: DocumentSnapshot;
  readonly view: ProjectView | null;
}

export type ProjectError =
  | { readonly code: 'notJson' }
  | { readonly code: 'notProject' }
  | { readonly code: 'newerVersion'; readonly version: number }
  /** Structurally invalid; path names the offending field (for the message and debugging). */
  | { readonly code: 'invalid'; readonly path: string };

export type ProjectParseResult = { readonly ok: true; readonly data: ProjectData } | { readonly ok: false; readonly error: ProjectError };

/** Serializes a drawing to the project JSON (compact: autosave shares the format). */
export function serializeProject(snapshot: DocumentSnapshot, view: ProjectView | null): string {
  return JSON.stringify({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    units: 'mm',
    currentLayerId: snapshot.currentLayerId,
    layers: snapshot.layers,
    entities: snapshot.entities,
    cam: snapshot.cam,
    view,
  });
}

/**
 * Upgrades older file versions step by step: MIGRATIONS[v] turns version v into v + 1.
 * 1 → 2: CAM data added; an older project opens with nothing entered.
 */
const MIGRATIONS: Readonly<Record<number, (raw: Record<string, unknown>) => Record<string, unknown>>> = {
  1: (raw) => ({ ...raw, cam: EMPTY_CAM }),
};

class Invalid extends Error {
  constructor(readonly path: string) {
    super(`invalid ${path}`);
  }
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function obj(v: unknown, path: string): Obj {
  if (!isObj(v)) throw new Invalid(path);
  return v;
}

function num(o: Obj, key: string, path: string): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Invalid(`${path}.${key}`);
  return v;
}

function positive(o: Obj, key: string, path: string): number {
  const v = num(o, key, path);
  if (!(v > 0)) throw new Invalid(`${path}.${key}`);
  return v;
}

function str(o: Obj, key: string, path: string): string {
  const v = o[key];
  if (typeof v !== 'string' || v.length === 0) throw new Invalid(`${path}.${key}`);
  return v;
}

function bool(o: Obj, key: string, path: string): boolean {
  const v = o[key];
  if (typeof v !== 'boolean') throw new Invalid(`${path}.${key}`);
  return v;
}

function point(o: Obj, key: string, path: string): { x: number; y: number } {
  const p = obj(o[key], `${path}.${key}`);
  return { x: num(p, 'x', `${path}.${key}`), y: num(p, 'y', `${path}.${key}`) };
}

function parseLayer(v: unknown, path: string): Layer {
  const o = obj(v, path);
  const color = num(o, 'color', path);
  if (!Number.isInteger(color) || color < 1 || color > 255) throw new Invalid(`${path}.color`);
  return {
    id: str(o, 'id', path),
    name: str(o, 'name', path),
    color,
    visible: bool(o, 'visible', path),
    locked: bool(o, 'locked', path),
  };
}

const DIM_TYPES: readonly DimType[] = ['linear', 'aligned', 'radius', 'diameter'];

/** Rebuilds an entity from untrusted data, keeping only known fields. */
function parseEntity(v: unknown, path: string): Entity {
  const o = obj(v, path);
  const id = str(o, 'id', path);
  const layerId = str(o, 'layerId', path);
  switch (o.kind) {
    case 'line':
      return { kind: 'line', p1: point(o, 'p1', path), p2: point(o, 'p2', path), id, layerId };
    case 'circle':
      return { kind: 'circle', center: point(o, 'center', path), r: positive(o, 'r', path), id, layerId };
    case 'arc':
      return {
        kind: 'arc',
        center: point(o, 'center', path),
        r: positive(o, 'r', path),
        start: normalizeAngle(num(o, 'start', path)),
        end: normalizeAngle(num(o, 'end', path)),
        id,
        layerId,
      };
    case 'polyline': {
      if (!Array.isArray(o.vertices) || o.vertices.length < 2) throw new Invalid(`${path}.vertices`);
      const vertices: PolyVertex[] = o.vertices.map((raw, i) => {
        const vp = `${path}.vertices[${i}]`;
        const vo = obj(raw, vp);
        return { x: num(vo, 'x', vp), y: num(vo, 'y', vp), bulge: num(vo, 'bulge', vp) };
      });
      return { kind: 'polyline', vertices, closed: bool(o, 'closed', path), id, layerId };
    }
    case 'text':
      return {
        kind: 'text',
        pos: point(o, 'pos', path),
        height: positive(o, 'height', path),
        angle: normalizeAngle(num(o, 'angle', path)),
        value: str(o, 'value', path),
        id,
        layerId,
      };
    case 'dimension': {
      const dimType = o.dimType;
      if (typeof dimType !== 'string' || !(DIM_TYPES as readonly string[]).includes(dimType)) {
        throw new Invalid(`${path}.dimType`);
      }
      return {
        kind: 'dimension',
        dimType: dimType as DimType,
        p1: point(o, 'p1', path),
        p2: point(o, 'p2', path),
        loc: point(o, 'loc', path),
        rotation: num(o, 'rotation', path),
        id,
        layerId,
      };
    }
    default:
      throw new Invalid(`${path}.kind`);
  }
}

/** Number, or null for a value the user has not entered; a missing field is an error. */
const numOrNull = (o: Obj, key: string, path: string): number | null => (o[key] === null ? null : num(o, key, path));

function list<T>(o: Obj, key: string, path: string, item: (v: unknown, path: string) => T): T[] {
  const v = o[key];
  if (!Array.isArray(v)) throw new Invalid(`${path}.${key}`);
  return v.map((x, i) => item(x, `${path}.${key}[${i}]`));
}

function uniqueIds(items: readonly { readonly id: string }[], path: string): void {
  const ids = new Set<string>();
  items.forEach((it, i) => {
    if (ids.has(it.id)) throw new Invalid(`${path}[${i}].id`);
    ids.add(it.id);
  });
}

function parseStock(v: unknown, path: string): Stock {
  const o = obj(v, path);
  const corner = (key: string) => ({ ...point(o, key, path), z: num(obj(o[key], `${path}.${key}`), 'z', `${path}.${key}`) });
  const min = corner('min');
  const max = corner('max');
  if (!(min.x < max.x && min.y < max.y && min.z < max.z)) throw new Invalid(path);
  return { min, max };
}

function parseTool(v: unknown, path: string): CamTool {
  const o = obj(v, path);
  return {
    id: str(o, 'id', path),
    number: numOrNull(o, 'number', path),
    radius: numOrNull(o, 'radius', path),
    speed: numOrNull(o, 'speed', path),
    feed: numOrNull(o, 'feed', path),
  };
}

function parseHoleRef(v: unknown, path: string): HoleRef {
  const o = obj(v, path);
  return { entityId: str(o, 'entityId', path), center: point(o, 'center', path), r: positive(o, 'r', path) };
}

function parseOperation(v: unknown, path: string): Operation {
  const o = obj(v, path);
  if (o.kind !== 'drill') throw new Invalid(`${path}.kind`);
  if (!(DRILL_CYCLES as readonly unknown[]).includes(o.cycle)) throw new Invalid(`${path}.cycle`);
  const raw = obj(o.q, `${path}.q`);
  const q: Partial<Record<CycleParam, number>> = {};
  for (const key of CYCLE_PARAMS) if (raw[key] !== undefined) q[key] = num(raw, key, `${path}.q`);
  return {
    id: str(o, 'id', path),
    kind: 'drill',
    cycle: o.cycle as DrillCycle,
    toolId: o.toolId === null ? null : str(o, 'toolId', path),
    coolant: o.coolant === null ? null : bool(o, 'coolant', path),
    holes: list(o, 'holes', path, parseHoleRef),
    q,
  };
}

function parseCam(v: unknown): CamData {
  const o = obj(v, 'cam');
  const tncVersion = numOrNull(o, 'tncVersion', 'cam');
  if (tncVersion !== null && !(Number.isInteger(tncVersion) && tncVersion > 0)) throw new Invalid('cam.tncVersion');
  const tools = list(o, 'tools', 'cam', parseTool);
  const operations = list(o, 'operations', 'cam', parseOperation);
  uniqueIds(tools, 'cam.tools');
  uniqueIds(operations, 'cam.operations');
  operations.forEach((op, i) => {
    if (op.toolId !== null && !tools.some((t) => t.id === op.toolId)) throw new Invalid(`cam.operations[${i}].toolId`);
  });
  return {
    tncVersion,
    stock: o.stock === null ? null : parseStock(o.stock, 'cam.stock'),
    datum: o.datum === null ? null : point(o, 'datum', 'cam'),
    safeZ: numOrNull(o, 'safeZ', 'cam'),
    tools,
    operations,
  };
}

function parseView(v: unknown): ProjectView | null {
  if (!isObj(v)) return null;
  const { cx, cy, scale } = v;
  if (typeof cx !== 'number' || typeof cy !== 'number' || typeof scale !== 'number') return null;
  if (![cx, cy, scale].every(Number.isFinite) || !(scale > 0)) return null;
  return { cx, cy, scale };
}

/** Parses and validates a project file; never throws. */
export function parseProject(text: string): ProjectParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: 'notJson' } };
  }
  if (!isObj(raw) || raw.format !== PROJECT_FORMAT) return { ok: false, error: { code: 'notProject' } };
  let version = raw.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: { code: 'invalid', path: 'version' } };
  }
  if (version > PROJECT_VERSION) return { ok: false, error: { code: 'newerVersion', version } };
  let data: Obj = raw;
  while (version < PROJECT_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) return { ok: false, error: { code: 'invalid', path: 'version' } };
    data = step(data);
    version++;
  }
  try {
    if (data.units !== 'mm') throw new Invalid('units');
    if (!Array.isArray(data.layers)) throw new Invalid('layers');
    const layers = data.layers.map((l, i) => parseLayer(l, `layers[${i}]`));
    const layerIds = new Set<string>();
    layers.forEach((l, i) => {
      if (layerIds.has(l.id)) throw new Invalid(`layers[${i}].id`);
      layerIds.add(l.id);
    });
    if (!layerIds.has(DEFAULT_LAYER_ID)) throw new Invalid('layers');
    if (!Array.isArray(data.entities)) throw new Invalid('entities');
    const entities = data.entities.map((e, i) => parseEntity(e, `entities[${i}]`));
    const ids = new Set<string>();
    entities.forEach((e, i) => {
      if (ids.has(e.id)) throw new Invalid(`entities[${i}].id`);
      if (!layerIds.has(e.layerId)) throw new Invalid(`entities[${i}].layerId`);
      ids.add(e.id);
    });
    const current = typeof data.currentLayerId === 'string' && layerIds.has(data.currentLayerId)
      ? data.currentLayerId
      : DEFAULT_LAYER_ID;
    return { ok: true, data: { snapshot: { layers, entities, currentLayerId: current, cam: parseCam(data.cam) }, view: parseView(data.view) } };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: { code: 'invalid', path: e.path } };
    throw e;
  }
}
