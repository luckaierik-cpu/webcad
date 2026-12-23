import { EPS_POINT } from '../geometry/tolerance';
import { pointsEqual } from '../geometry/vec';
import type { CamTool, CycleParam, DrillCycle, DrillOperation } from '../model/cam';
import type { ReadonlyDocument } from '../model/document';
import type { CircleEntity } from '../model/entities';
import { cycleFields, MAX_COORD, paramProblem, toStep, usesFeed, type ParamProblem } from './cycles';
import { holePositions, holeRefs } from './drill';
import { isKnownTncVersion, TOOL_NUMBER_MAX } from './tnc';

/** Operation a problem belongs to: its place in the list (from 1) and cycle. */
interface InOperation {
  readonly index: number;
  readonly cycle: DrillCycle;
}
export type ProgramProblem =
  | { readonly code: 'noVersion' | 'unknownVersion' | 'noDatum' | 'noStock' | 'noSafeZ' | 'safeZLow' | 'noOperations' | 'range' }
  | (InOperation & { readonly code: 'noTool' | 'noToolNumber' | 'noSpeed' | 'noFeed' | 'noCoolant' | 'noHoles' | 'travelLow' | 'range' | 'surfaceLow' })
  | (InOperation & { readonly code: 'missing'; readonly q: CycleParam })
  | (InOperation & { readonly code: 'invalid'; readonly q: CycleParam; readonly problem: ParamProblem })
  /** Holes that were moved, resized or deleted since the operation was made. */
  | (InOperation & { readonly code: 'changed'; readonly count: number });

export interface ProgramCheck {
  /** Block the export. */
  readonly errors: readonly ProgramProblem[];
  /** The user decides. */
  readonly warnings: readonly ProgramProblem[];
}

type Drawing = Pick<ReadonlyDocument, 'entity' | 'cam'>;

const circleOf = (doc: Drawing, id: string): CircleEntity | null => {
  const e = doc.entity(id);
  return e?.kind === 'circle' ? e : null;
};

/** Number of holes of an operation that differ from the drawing; 0 = the operation is valid. */
export const changedHoles = (doc: Drawing, op: DrillOperation): number =>
  op.holes.filter((h) => {
    const c = circleOf(doc, h.entityId);
    return !c || !pointsEqual(c.center, h.center) || Math.abs(c.r - h.r) > EPS_POINT;
  }).length;

/** Takes the holes from the drawing as it is now; deleted ones are left out. */
export const refreshHoles = (doc: Drawing, op: DrillOperation): DrillOperation => ({
  ...op,
  holes: holeRefs(op.holes.map((h) => circleOf(doc, h.entityId)).filter((c) => c !== null)),
});

const positive = (v: number | null): boolean => v !== null && toStep(v) > 0;
const inRange = (...values: number[]): boolean => values.every((v) => Math.abs(v) <= MAX_COORD);

/** Everything that keeps the program from being written, all at once. */
export function checkProgram(doc: Drawing): ProgramCheck {
  const { cam } = doc;
  const { stock, datum, safeZ } = cam;
  const errors: ProgramProblem[] = [];
  const warnings: ProgramProblem[] = [];
  if (cam.tncVersion === null) errors.push({ code: 'noVersion' });
  else if (!isKnownTncVersion(cam.tncVersion)) errors.push({ code: 'unknownVersion' });
  if (!datum) errors.push({ code: 'noDatum' });
  if (!stock) errors.push({ code: 'noStock' });
  if (safeZ === null) errors.push({ code: 'noSafeZ' });
  else if (stock && toStep(safeZ) <= stock.max.z) errors.push({ code: 'safeZLow' });
  if (stock && datum && !inRange(stock.min.x - datum.x, stock.min.y - datum.y, stock.min.z, stock.max.x - datum.x, stock.max.y - datum.y, stock.max.z, safeZ ?? 0)) {
    errors.push({ code: 'range' });
  }
  if (!cam.operations.length) errors.push({ code: 'noOperations' });

  cam.operations.forEach((op, i) => {
    const at: InOperation = { index: i + 1, cycle: op.cycle };
    const count = changedHoles(doc, op);
    if (count) errors.push({ ...at, code: 'changed', count });
    if (!op.holes.length) errors.push({ ...at, code: 'noHoles' });
    const tool = cam.tools.find((t) => t.id === op.toolId);
    if (tool) errors.push(...toolProblems(tool, op.cycle).map((code) => ({ ...at, code })));
    else errors.push({ ...at, code: 'noTool' });
    if (op.coolant === null) errors.push({ ...at, code: 'noCoolant' });
    for (const f of cycleFields(op.cycle, cam.tncVersion)) {
      if (f.source !== 'user') continue;
      const v = op.q[f.q];
      if (v === undefined) {
        errors.push({ ...at, code: 'missing', q: f.q });
        continue;
      }
      const problem = paramProblem(f.q, v);
      if (problem) errors.push({ ...at, code: 'invalid', q: f.q, problem });
    }
    if (datum && !holePositions(op, datum).every((p) => inRange(p.x, p.y))) errors.push({ ...at, code: 'range' });

    const { Q200, Q203, Q204 } = op.q;
    if (!stock || Q200 === undefined || Q203 === undefined || Q204 === undefined) return;
    // Between holes the tool moves at the higher of both clearances above the surface.
    if (op.holes.length > 1 && toStep(Q203 + Math.max(Q200, Q204)) <= stock.max.z) errors.push({ ...at, code: 'travelLow' });
    // The cycle goes down to the set-up clearance at rapid traverse.
    else if (toStep(Q203 + Q200) <= stock.max.z) warnings.push({ ...at, code: 'surfaceLow' });
  });
  return { errors, warnings };
}

function toolProblems(tool: CamTool, cycle: DrillCycle): ('noToolNumber' | 'noSpeed' | 'noFeed')[] {
  const n = tool.number;
  const out: ('noToolNumber' | 'noSpeed' | 'noFeed')[] = [];
  if (n === null || !Number.isInteger(n) || n < 1 || n > TOOL_NUMBER_MAX) out.push('noToolNumber');
  if (!positive(tool.speed)) out.push('noSpeed');
  // Tapping has no feed rate; a wrong one would still get into TOOL CALL.
  if (usesFeed(cycle) ? !positive(tool.feed) : tool.feed !== null && !positive(tool.feed)) out.push('noFeed');
  return out;
}
