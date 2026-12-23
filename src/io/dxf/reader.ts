import { EMPTY_CAM } from '../../model/cam';
import { angleOf, degToRad, normalizeAngle } from '../../geometry/angle';
import { textLength } from '../../geometry/text';
import { mirrorShape } from '../../geometry/transform';
import { add, distance, fromPolar, perp, scale, sub, vec, type Vec2 } from '../../geometry/vec';
import { cleanText } from '../../util/text';
import { EPS_POINT } from '../../geometry/tolerance';
import { textShape, type AnyShape, type PolyVertex } from '../../geometry/shapes';
import type { DocumentSnapshot } from '../../model/document';
import { makeEntity, type Entity, type EntityId, type LayerId } from '../../model/entities';
import { DEFAULT_LAYER_ID, defaultLayer, type Layer } from '../../model/layer';
import { fromDxfText, tokenize, type DxfPair } from './tokens';
import { dxfUnits, type DxfUnits } from './units';

export type DxfReadError = 'binary' | 'malformed' | 'noEntities';

/** Number of entities by DXF type. */
export type TypeCounts = Readonly<Record<string, number>>;

export interface DxfImport {
  readonly snapshot: DocumentSnapshot;
  /** Entities in the file; imported + skipped + degenerate + paperSpace always add up to this. */
  readonly total: number;
  /** Unsupported or damaged entities by DXF type, e.g. { MTEXT: 3, HATCH: 1 }. */
  readonly skipped: TypeCounts;
  /** Units of the file when they are not mm (the snapshot is in mm already); null = mm or no units. */
  readonly units: DxfUnits | null;
  /** Entities of supported types with nothing to draw (zero length or radius, empty text). */
  readonly degenerate: TypeCounts;
  /** Paper-space entities (layouts are not supported). */
  readonly paperSpace: TypeCounts;
}

export type DxfReadResult = { readonly ok: true; readonly data: DxfImport } | { readonly ok: false; readonly error: DxfReadError };

export interface DxfIds {
  allocId(): EntityId;
  allocLayerId(): LayerId;
}

/** One entity record: its type and the pairs up to the next group code 0. */
interface Rec {
  readonly type: string;
  readonly pairs: readonly DxfPair[];
  /** Length of one drawing unit in mm. */
  readonly mm: number;
}

function records(pairs: readonly DxfPair[], from: number, to: number, mm = 1): Rec[] {
  const out: Rec[] = [];
  let cur: { type: string; pairs: DxfPair[]; mm: number } | null = null;
  for (let i = from; i < to; i++) {
    const p = pairs[i]!;
    if (p.code === 0) {
      cur = { type: p.value.trim().toUpperCase(), pairs: [], mm };
      out.push(cur);
    } else cur?.pairs.push(p);
  }
  return out;
}

const first = (r: Rec, code: number): string | undefined => r.pairs.find((p) => p.code === code)?.value;

function num(r: Rec, code: number, fallback = NaN): number {
  const v = first(r, code);
  if (v === undefined) return fallback;
  const n = parseFloat(v.trim());
  return Number.isFinite(n) ? n : fallback;
}

const int = (r: Rec, code: number, fallback = 0): number => Math.trunc(num(r, code, fallback));
/** A length in mm. */
const len = (r: Rec, code: number): number => num(r, code) * r.mm;
/** A point in mm. */
const pt = (r: Rec, code: number): Vec2 => vec(len(r, code), len(r, code + 10));
const finite = (...vs: number[]) => vs.every(Number.isFinite);
const finitePt = (p: Vec2) => finite(p.x, p.y);

/** Extrusion direction (0,0,-1) mirrors the object coordinate system in X; other tilts are unsupported. */
function extrusion(r: Rec): 1 | -1 | null {
  const ex = num(r, 210, 0);
  const ey = num(r, 220, 0);
  const ez = num(r, 230, 1);
  if (Math.abs(ex) > EPS_POINT || Math.abs(ey) > EPS_POINT) return null;
  return ez < 0 ? -1 : 1;
}

/** Sections as [start, end) pair index ranges keyed by section name. */
function sections(pairs: readonly DxfPair[]): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i]!;
    if (p.code === 0 && p.value.trim() === 'SECTION') {
      const name = pairs[i + 1]?.code === 2 ? pairs[i + 1]!.value.trim().toUpperCase() : '';
      let j = i + 2;
      while (j < pairs.length && !(pairs[j]!.code === 0 && pairs[j]!.value.trim() === 'ENDSEC')) j++;
      out.set(name, [i + 2, j]);
      i = j;
    }
  }
  return out;
}

function headerVar(pairs: readonly DxfPair[], range: [number, number] | undefined, name: string): DxfPair[] | null {
  if (!range) return null;
  for (let i = range[0]; i < range[1]; i++) {
    if (pairs[i]!.code === 9 && pairs[i]!.value.trim() === name) {
      const out: DxfPair[] = [];
      for (let j = i + 1; j < range[1] && pairs[j]!.code !== 9; j++) out.push(pairs[j]!);
      return out;
    }
  }
  return null;
}

/**
 * Reads an ASCII DXF (R12 or newer): LINE, CIRCLE, ARC, LWPOLYLINE, 2D POLYLINE, TEXT, DIMENSION
 * (linear, aligned, radius, diameter) and the LAYER table. Everything else is counted as skipped.
 * Lengths are converted to mm by $INSUNITS. The result replaces the drawing; entity colors and linetypes are not imported (layer colors are).
 */
export function readDxf(text: string, ids: DxfIds): DxfReadResult {
  if (text.startsWith('AutoCAD Binary DXF')) return { ok: false, error: 'binary' };
  const pairs = tokenize(text);
  if (!pairs) return { ok: false, error: 'malformed' };
  const secs = sections(pairs);
  const entSec = secs.get('ENTITIES');
  if (!entSec) return { ok: false, error: secs.size ? 'noEntities' : 'malformed' };

  // ---- layers ----
  const layers: Layer[] = [defaultLayer()];
  const byName = new Map<string, LayerId>([['0', DEFAULT_LAYER_ID]]);
  const addLayer = (rawName: string, color: number, visible: boolean, locked: boolean): LayerId => {
    const key = rawName.trim().toUpperCase();
    const existing = byName.get(key);
    const c = Math.abs(color) >= 1 && Math.abs(color) <= 255 ? Math.abs(Math.trunc(color)) : 7;
    if (existing !== undefined) {
      if (existing === DEFAULT_LAYER_ID) layers[0] = { ...layers[0]!, color: c, visible, locked };
      return existing;
    }
    const layer: Layer = { id: ids.allocLayerId(), name: rawName.trim().slice(0, 31) || key, color: c, visible, locked };
    layers.push(layer);
    byName.set(key, layer.id);
    return layer.id;
  };
  const tables = secs.get('TABLES');
  if (tables) {
    let inLayerTable = false;
    for (const r of records(pairs, tables[0], tables[1])) {
      if (r.type === 'TABLE') inLayerTable = first(r, 2)?.trim().toUpperCase() === 'LAYER';
      else if (r.type === 'ENDTAB') inLayerTable = false;
      else if (inLayerTable && r.type === 'LAYER') {
        const name = first(r, 2);
        if (!name?.trim()) continue;
        const color = int(r, 62, 7);
        const flags = int(r, 70, 0);
        // Off (negative color) and frozen (flag 1) both hide the layer.
        addLayer(name, color, color >= 0 && (flags & 1) === 0, (flags & 4) !== 0);
      }
    }
  }
  const layerOf = (r: Rec): LayerId => addLayer(first(r, 8) ?? '0', 7, true, false);

  const unitsPair = headerVar(pairs, secs.get('HEADER'), '$INSUNITS')?.find((p) => p.code === 70);
  const units = dxfUnits(unitsPair ? parseInt(unitsPair.value.trim(), 10) : 0);

  // ---- entities ----
  const entities: Entity[] = [];
  const skipped: Record<string, number> = {};
  const degenerate: Record<string, number> = {};
  const paperSpace: Record<string, number> = {};
  let total = 0;
  const count = (where: Record<string, number>, type: string) => {
    where[type] = (where[type] ?? 0) + 1;
  };
  const recs = records(pairs, entSec[0], entSec[1], units?.factor ?? 1);
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i]!;
    total++;
    // POLYLINE owns the following VERTEX records up to SEQEND, INSERT with attributes (group 66) its ATTRIBs.
    const parts: Rec[] = [];
    const partType = r.type === 'POLYLINE' ? 'VERTEX' : r.type === 'INSERT' && int(r, 66) === 1 ? 'ATTRIB' : null;
    if (partType) {
      while (recs[i + 1]?.type === partType) parts.push(recs[++i]!);
      if (recs[i + 1]?.type === 'SEQEND') i++;
    }
    if (int(r, 67, 0) === 1) {
      count(paperSpace, r.type);
      continue;
    }
    const e = readEntity(r, parts);
    if (e === 'skip') count(skipped, r.type);
    else if (e === 'degenerate') count(degenerate, r.type);
    else entities.push(makeEntity(e, ids.allocId(), layerOf(r)));
  }

  return {
    ok: true,
    data: {
      snapshot: { layers, entities, currentLayerId: DEFAULT_LAYER_ID, cam: EMPTY_CAM },
      total,
      skipped,
      units,
      degenerate,
      paperSpace,
    },
  };
}

type Shapeish = AnyShape;

function readEntity(r: Rec, vertices: readonly Rec[]): Shapeish | 'skip' | 'degenerate' {
  switch (r.type) {
    case 'LINE': {
      const p1 = pt(r, 10);
      const p2 = pt(r, 11);
      // LINE coordinates are in WCS (no object coordinate system to resolve).
      if (!finitePt(p1) || !finitePt(p2)) return 'skip';
      if (distance(p1, p2) < EPS_POINT) return 'degenerate';
      return { kind: 'line', p1, p2 };
    }
    case 'CIRCLE':
    case 'ARC': {
      const ex = extrusion(r);
      if (ex === null) return 'skip';
      let c = pt(r, 10);
      const rad = len(r, 40);
      if (!finitePt(c) || !Number.isFinite(rad)) return 'skip';
      if (!(rad > EPS_POINT)) return 'degenerate';
      if (ex === -1) c = vec(-c.x, c.y);
      if (r.type === 'CIRCLE') return { kind: 'circle', center: c, r: rad };
      let start = degToRad(num(r, 50, 0));
      let end = degToRad(num(r, 51, 360));
      if (ex === -1) [start, end] = [Math.PI - end, Math.PI - start];
      return { kind: 'arc', center: c, r: rad, start: normalizeAngle(start), end: normalizeAngle(end) };
    }
    case 'LWPOLYLINE': {
      const ex = extrusion(r);
      if (ex === null) return 'skip';
      const vs: PolyVertex[] = [];
      for (const p of r.pairs) {
        if (p.code === 10) vs.push({ x: parseFloat(p.value) * r.mm, y: NaN, bulge: 0 });
        else if (p.code === 20 && vs.length) vs[vs.length - 1] = { ...vs[vs.length - 1]!, y: parseFloat(p.value) * r.mm };
        else if (p.code === 42 && vs.length) vs[vs.length - 1] = { ...vs[vs.length - 1]!, bulge: parseFloat(p.value) };
      }
      return polyline(vs, (int(r, 70) & 1) !== 0, ex);
    }
    case 'POLYLINE': {
      const flags = int(r, 70);
      // 3D polylines (8), polygon meshes (16) and polyface meshes (64) are not 2D drawings.
      if (flags & (8 | 16 | 64)) return 'skip';
      const ex = extrusion(r);
      if (ex === null) return 'skip';
      const vs = vertices
        .filter((v) => (int(v, 70) & 16) === 0) // spline frame control points
        .map((v) => ({ x: len(v, 10), y: len(v, 20), bulge: num(v, 42, 0) }));
      return polyline(vs, (flags & 1) !== 0, ex);
    }
    case 'TEXT':
      return text(r);
    case 'DIMENSION':
      return dimension(r);
    default:
      return 'skip';
  }
}

function polyline(raw: readonly PolyVertex[], closed: boolean, ex: 1 | -1): Shapeish | 'skip' | 'degenerate' {
  if (!raw.every((v) => finite(v.x, v.y, v.bulge))) return 'skip';
  const vs = ex === -1 ? raw.map((v) => ({ x: -v.x, y: v.y, bulge: -v.bulge })) : [...raw];
  // Drop consecutive duplicates (and a closing vertex repeating the first one).
  const clean: PolyVertex[] = [];
  for (const v of vs) {
    const prev = clean[clean.length - 1];
    if (prev && distance(prev, v) < EPS_POINT) clean[clean.length - 1] = { ...prev, bulge: v.bulge };
    else clean.push(v);
  }
  if (closed && clean.length > 2 && distance(clean[0]!, clean[clean.length - 1]!) < EPS_POINT) clean.pop();
  if (clean.length < 2) return 'degenerate';
  return { kind: 'polyline', vertices: clean, closed: closed && clean.length > 2 };
}

/**
 * TEXT with any justification, converted to the bottom-left point the drawing stores (the length of the
 * text is ours, not that of the original font). Width factor, slant and font are not imported.
 */
function text(r: Rec): Shapeish | 'skip' | 'degenerate' {
  const ex = extrusion(r);
  const height = len(r, 40);
  const pos = pt(r, 10);
  if (ex === null || !Number.isFinite(height) || !finitePt(pos)) return 'skip';
  const value = cleanText(fromDxfText(first(r, 1) ?? ''));
  if (!value.trim() || !(height > EPS_POINT)) return 'degenerate';
  const [h, v] = [int(r, 72), int(r, 73)];
  const align = pt(r, 11);
  let angle = normalizeAngle(degToRad(num(r, 50, 0)));
  let origin = pos;
  if (finitePt(align) && (h !== 0 || v !== 0)) {
    // 3 = aligned, 5 = fit: the baseline runs from the first point to the second one.
    if (h === 3 || h === 5) {
      if (distance(pos, align) > EPS_POINT) angle = angleOf(sub(align, pos));
    } else {
      const u = fromPolar(1, angle);
      const back = h === 2 ? 1 : h === 1 || h === 4 ? 0.5 : 0;
      const down = h === 4 || v === 2 ? 0.5 : v === 3 ? 1 : 0;
      origin = sub(align, add(scale(u, back * textLength(value, height)), scale(perp(u), down * height)));
    }
  }
  const shape = textShape(origin, height, angle, value);
  return ex === 1 ? shape : mirrorShape(shape, vec(0, 0), vec(0, 1))!;
}

function dimension(r: Rec): Shapeish | 'skip' | 'degenerate' {
  const type = int(r, 70) & 7;
  const def = pt(r, 10);
  const text = pt(r, 11);
  if (type === 0 || type === 1) {
    const p1 = pt(r, 13);
    const p2 = pt(r, 14);
    if (![def, p1, p2].every(finitePt)) return 'skip';
    const rotation = type === 0 ? normalizeAngle(degToRad(num(r, 50, 0))) : 0;
    return { kind: 'dimension', dimType: type === 0 ? 'linear' : 'aligned', p1, p2, loc: def, rotation };
  }
  if (type === 3 || type === 4) {
    const q = pt(r, 15);
    if (![def, q].every(finitePt)) return 'skip';
    if (distance(def, q) < EPS_POINT) return 'degenerate';
    const loc = finitePt(text) ? text : q;
    if (type === 4) return { kind: 'dimension', dimType: 'radius', p1: def, p2: q, loc, rotation: 0 };
    // Diameter: keep the circle point nearer to the text as p2.
    const [p1, p2] = distance(q, loc) <= distance(def, loc) ? [def, q] : [q, def];
    return { kind: 'dimension', dimType: 'diameter', p1, p2, loc, rotation: 0 };
  }
  return 'skip'; // angular and ordinate dimensions
}
