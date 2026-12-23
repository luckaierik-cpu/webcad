import type { Vec2 } from '../geometry/vec';
import type { EntityId } from './entities';

/**
 * CAM data of a project. A value the user has not entered is null (or missing in `q`): nothing
 * technological is ever filled in by the app.
 */
export type CamToolId = string;
export type OperationId = string;

/** Raw part. x, y in drawing coordinates, z in program coordinates (the drawing has no Z). */
export interface Stock {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
}

export interface CamTool {
  readonly id: CamToolId;
  /** Tool number T of TOOL.T. */
  readonly number: number | null;
  /** Radius R in mm. */
  readonly radius: number | null;
  /** Spindle speed S in rpm. */
  readonly speed: number | null;
  /** Feed rate F in mm/min. */
  readonly feed: number | null;
}

/** Drilling cycles of the TNC 640: centering, drilling, reaming, rigid tapping. */
export const DRILL_CYCLES = [240, 200, 201, 207] as const;
export type DrillCycle = (typeof DRILL_CYCLES)[number];

/** Cycle parameters the user enters (the feed rate Q206 comes from the tool). */
export const CYCLE_PARAMS = ['Q200', 'Q201', 'Q202', 'Q203', 'Q204', 'Q208', 'Q210', 'Q211', 'Q239', 'Q253', 'Q342', 'Q395'] as const;
export type CycleParam = (typeof CYCLE_PARAMS)[number];
export type CycleValues = Readonly<Partial<Record<CycleParam, number>>>;

/** Hole as it was in the drawing when the operation was made (drawing coordinates). */
export interface HoleRef {
  readonly entityId: EntityId;
  readonly center: Vec2;
  readonly r: number;
}

export interface DrillOperation {
  readonly id: OperationId;
  readonly kind: 'drill';
  readonly cycle: DrillCycle;
  readonly toolId: CamToolId | null;
  readonly coolant: boolean | null;
  readonly holes: readonly HoleRef[];
  readonly q: CycleValues;
}
export type Operation = DrillOperation;

export interface CamData {
  /** Version of NC software 34059x-NN of the control (NN), or null. */
  readonly tncVersion: number | null;
  readonly stock: Stock | null;
  /** Program zero in drawing coordinates. */
  readonly datum: Vec2 | null;
  /** Height above the part for moves between operations, in program coordinates. */
  readonly safeZ: number | null;
  readonly tools: readonly CamTool[];
  readonly operations: readonly Operation[];
}

export const EMPTY_CAM: CamData = { tncVersion: null, stock: null, datum: null, safeZ: null, tools: [], operations: [] };

export const isEmptyCam = (c: CamData): boolean =>
  c.tncVersion === null && c.stock === null && c.datum === null && c.safeZ === null && !c.tools.length && !c.operations.length;

/** Next free id such as "t3" (prefix + number, one above the highest used). */
export function nextCamId(items: readonly { readonly id: string }[], prefix: string): string {
  let max = 0;
  for (const { id } of items) {
    const n = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : NaN;
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${max + 1}`;
}

/** Replaces the item with the same id, or appends it. */
const put = <T extends { readonly id: string }>(items: readonly T[], item: T): readonly T[] =>
  items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item];

export const putTool = (c: CamData, t: CamTool): CamData => ({ ...c, tools: put(c.tools, t) });
export const putOperation = (c: CamData, o: Operation): CamData => ({ ...c, operations: put(c.operations, o) });

export const isToolUsed = (c: CamData, id: CamToolId): boolean => c.operations.some((o) => o.toolId === id);

/** Removes a tool; operations that used it are left without a tool. */
export const removeTool = (c: CamData, id: CamToolId): CamData => ({
  ...c,
  tools: c.tools.filter((t) => t.id !== id),
  operations: c.operations.map((o) => (o.toolId === id ? { ...o, toolId: null } : o)),
});

export const removeOperation = (c: CamData, id: OperationId): CamData => ({
  ...c,
  operations: c.operations.filter((o) => o.id !== id),
});

/** Moves an operation earlier (−1) or later (+1); at the ends nothing changes. */
export function moveOperation(c: CamData, id: OperationId, by: -1 | 1): CamData {
  const i = c.operations.findIndex((o) => o.id === id);
  const j = i + by;
  const a = c.operations[i];
  const b = c.operations[j];
  if (!a || !b) return c;
  const operations = [...c.operations];
  operations[i] = b;
  operations[j] = a;
  return { ...c, operations };
}
