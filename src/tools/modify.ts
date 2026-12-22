import { polarArrayAngles, rectangularArrayOffsets } from '../geometry/array';
import { bboxExpand, bboxIntersects, bboxOfShape } from '../geometry/bbox';
import { chainShapes, chainToPolyline } from '../geometry/chain';
import { paramOf } from '../geometry/curve';
import { extendShape } from '../geometry/extend';
import { filletPolylineVertices, filletPrimitives, type FilletFailure } from '../geometry/fillet';
import { offsetThrough, offsetTowards } from '../geometry/offset';
import { polylinePrimitives, segmentCount } from '../geometry/polyline';
import { isCurve, lineShape, type AnyShape, type Shape } from '../geometry/shapes';
import { angleOf, TAU } from '../geometry/angle';
import { EPS_POINT } from '../geometry/tolerance';
import { mirrorShape, rotateShape, scaleShape, translateShape } from '../geometry/transform';
import { trimShape } from '../geometry/trim';
import { sub, type Vec2 } from '../geometry/vec';
import { AddEntities, RemoveEntities, ReplaceEntities } from '../commands/entityCommands';
import { makeEntity, type CurveEntity, type Entity } from '../model/entities';
import { isVisible } from '../model/query';
import { sk } from '../i18n/sk';
import { OPT_NO, OPT_POLAR, OPT_POLYLINE, OPT_RADIUS, OPT_RECTANGULAR, OPT_REFERENCE, OPT_THROUGH, OPT_TOLERANCE, OPT_UNDO, OPT_YES } from './options';
import type { SelectionResult, ToolContext, ToolDef } from './types';

/** Same entity identity with new geometry. */
const withShape = (e: Entity, s: AnyShape): Entity => makeEntity(s, e.id, e.layerId);

/** Asks for objects; returns the entities (empty when the user just pressed Enter). */
async function selectEntities(ctx: ToolContext): Promise<Entity[]> {
  return resolveSelection(ctx, await ctx.getSelection({ prompt: sk.prompts.selectObjects }));
}

function resolveSelection(ctx: ToolContext, sel: SelectionResult): Entity[] {
  if (sel.type !== 'selection') return [];
  const ents = sel.ids.map((id) => ctx.doc.entity(id)).filter((e): e is Entity => e !== undefined);
  ctx.highlight(ents.map((e) => e.id));
  return ents;
}

export const eraseTool: ToolDef = {
  id: 'erase',
  names: ['ZMAZAT', 'ERASE', 'E'],
  label: sk.tools.erase,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    ctx.execute(new RemoveEntities(ents.map((e) => e.id), sk.tools.erase));
    ctx.message(sk.messages.erased(ents.length));
  },
};

export const moveTool: ToolDef = {
  id: 'move',
  names: ['POSUN', 'MOVE', 'M'],
  label: sk.tools.move,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const b = await ctx.getPoint({ prompt: sk.prompts.basePoint });
    if (b.type !== 'point') return;
    const base = b.p;
    const moved = (to: Vec2) => ents.map((e) => translateShape(e, sub(to, base)));
    const t = await ctx.getPoint({
      prompt: sk.prompts.moveSecond,
      base,
      preview: (c) => [lineShape(base, c), ...moved(c)],
    });
    if (t.type !== 'point') return;
    const d = sub(t.p, base);
    ctx.execute(new ReplaceEntities(ents, ents.map((e) => withShape(e, translateShape(e, d))), sk.tools.move));
  },
};

export const copyTool: ToolDef = {
  id: 'copy',
  names: ['KOPIA', 'COPY', 'CO', 'CP'],
  label: sk.tools.copy,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const b = await ctx.getPoint({ prompt: sk.prompts.basePoint });
    if (b.type !== 'point') return;
    const base = b.p;
    let copies = 0;
    // Like AutoCAD: copies repeat until Enter / Esc.
    for (;;) {
      const t = await ctx.getPoint({
        prompt: sk.prompts.copySecond,
        base,
        preview: (c) => [lineShape(base, c), ...ents.map((e) => translateShape(e, sub(c, base)))],
      });
      if (t.type !== 'point') break;
      const d = sub(t.p, base);
      ctx.execute(
        new AddEntities(
          ents.map((e) => makeEntity(translateShape(e, d), ctx.newId(), e.layerId)),
          sk.tools.copy,
        ),
      );
      copies++;
    }
    if (copies) ctx.message(sk.messages.copied(copies * ents.length));
  },
};

export const rotateTool: ToolDef = {
  id: 'rotate',
  names: ['OTOC', 'ROTATE', 'RO'],
  label: sk.tools.rotate,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const b = await ctx.getPoint({ prompt: sk.prompts.rotateBase });
    if (b.type !== 'point') return;
    const base = b.p;
    const a = await ctx.getAngle({
      prompt: sk.prompts.rotateAngle,
      base,
      preview: (c) => {
        const ang = Math.atan2(c.y - base.y, c.x - base.x);
        return [lineShape(base, c), ...ents.map((e) => rotateShape(e, base, ang))];
      },
    });
    if (a.type !== 'angle') return;
    ctx.execute(new ReplaceEntities(ents, ents.map((e) => withShape(e, rotateShape(e, base, a.value))), sk.tools.rotate));
  },
};

/** Asks for a length > 0 until one is given; null on Enter (when allowed) or an option. */
export async function positiveLength(
  ctx: ToolContext,
  req: { prompt: string; base?: Vec2; preview?: (c: Vec2) => readonly AnyShape[] },
  onEnter: number | null,
): Promise<number | null> {
  for (;;) {
    const r = await ctx.getDistance(req);
    if (r.type === 'enter') return onEnter;
    if (r.type !== 'number') return null;
    if (r.value > EPS_POINT) return r.value;
    ctx.message(sk.messages.invalidDistance);
  }
}

/** Asks for a gap tolerance (mm); 0 = the ends must meet. Enter keeps the current one. */
export async function askTolerance(ctx: ToolContext, prompt: (current: number) => string, current: number): Promise<number> {
  for (;;) {
    const r = await ctx.getDistance({ prompt: prompt(current) });
    if (r.type !== 'number') return current;
    if (r.value >= 0) return r.value;
    ctx.message(sk.messages.invalidTolerance);
  }
}

export const scaleTool: ToolDef = {
  id: 'scale',
  names: ['MIERKA', 'SCALE', 'SC'],
  label: sk.tools.scale,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const b = await ctx.getPoint({ prompt: sk.prompts.basePoint });
    if (b.type !== 'point') return;
    const base = b.p;
    const scaled = (f: number) => ents.flatMap((e) => scaleShape(e, base, f) ?? []);
    const apply = (f: number) =>
      ctx.execute(new ReplaceEntities(ents, ents.map((e) => withShape(e, scaleShape(e, base, f)!)), sk.tools.scale));
    let factor: number | null = null;
    while (factor === null) {
      // Like AutoCAD: a picked point gives the factor as its distance from the base point.
      const r = await ctx.getDistance({
        prompt: sk.prompts.scaleFactor,
        options: [OPT_REFERENCE],
        base,
        preview: (c) => [lineShape(base, c), ...scaled(Math.hypot(c.x - base.x, c.y - base.y))],
      });
      if (r.type === 'enter') return;
      let candidate: number;
      if (r.type === 'option') {
        const ref = await positiveLength(ctx, { prompt: sk.prompts.scaleRefLength }, 1);
        if (ref === null) return;
        const len = await positiveLength(
          ctx,
          {
            prompt: sk.prompts.scaleNewLength,
            base,
            preview: (c) => [lineShape(base, c), ...scaled(Math.hypot(c.x - base.x, c.y - base.y) / ref)],
          },
          null,
        );
        if (len === null) return;
        candidate = len / ref;
      } else candidate = r.value;
      if (scaleShape(ents[0]!, base, candidate)) factor = candidate;
      else ctx.message(sk.messages.invalidScale);
    }
    apply(factor);
  },
};

/** Most objects one array may consist of (including the originals): keeps a typo from freezing a phone. */
const MAX_ARRAY_OBJECTS = 10_000;
/** Most copies drawn while the cursor moves. */
const MAX_ARRAY_PREVIEW = 500;

/** Asks for a whole number from 1 to max until one is given; Enter gives def (null = end the command). */
async function askCount(ctx: ToolContext, prompt: string, max: number, def: number | null): Promise<number | null> {
  for (;;) {
    const r = await ctx.getNumber({ prompt });
    if (r.type === 'enter') return def;
    if (!Number.isInteger(r.value) || r.value < 1) ctx.message(sk.messages.arrayCountInvalid);
    else if (r.value > max) ctx.message(sk.messages.arrayTooMany(max));
    else return r.value;
  }
}

/** Asks for a signed non-zero spacing; null on Enter. A single row / column needs none (0). */
async function askSpacing(ctx: ToolContext, prompt: string, count: number): Promise<number | null> {
  if (count === 1) return 0;
  for (;;) {
    const r = await ctx.getDistance({ prompt });
    if (r.type !== 'number') return null;
    if (Math.abs(r.value) > EPS_POINT) return r.value;
    ctx.message(sk.messages.arrayZeroSpacing);
  }
}

/** Adds the copies as one undo step; every copy stays on the layer of its source. */
function addArrayCopies(ctx: ToolContext, ents: readonly Entity[], copies: readonly AnyShape[][]): void {
  const added = copies.flatMap((shapes) => shapes.map((s, i) => makeEntity(s, ctx.newId(), ents[i]!.layerId)));
  ctx.execute(new AddEntities(added, sk.tools.array));
  ctx.message(sk.messages.arrayDone(copies.length + 1, added.length));
}

async function rectangularArray(ctx: ToolContext, ents: readonly Entity[], maxItems: number): Promise<void> {
  const rows = await askCount(ctx, sk.prompts.arrayRows, maxItems, 1);
  if (rows === null) return;
  const columns = await askCount(ctx, sk.prompts.arrayColumns, Math.floor(maxItems / rows), 1);
  if (columns === null) return;
  if (rows * columns === 1) return ctx.message(sk.messages.arrayOnlyOne);
  const dy = await askSpacing(ctx, sk.prompts.arrayRowSpacing, rows);
  if (dy === null) return;
  const dx = await askSpacing(ctx, sk.prompts.arrayColumnSpacing, columns);
  if (dx === null) return;
  const offsets = rectangularArrayOffsets(rows, columns, dy, dx);
  if (offsets) addArrayCopies(ctx, ents, offsets.map((d) => ents.map((e) => translateShape(e, d))));
}

async function polarArray(ctx: ToolContext, ents: readonly Entity[], maxItems: number): Promise<void> {
  const c = await ctx.getPoint({ prompt: sk.prompts.arrayCenter });
  if (c.type !== 'point') return;
  const center = c.p;
  const count = await askCount(ctx, sk.prompts.arrayCount, maxItems, null);
  if (count === null) return;
  if (count === 1) return ctx.message(sk.messages.arrayOnlyOne);
  const rotated = (angles: readonly number[]) => angles.map((a) => ents.map((e) => rotateShape(e, center, a)));
  const previewItems = Math.max(1, Math.floor(MAX_ARRAY_PREVIEW / ents.length));
  for (;;) {
    const a = await ctx.getAngle({
      prompt: sk.prompts.arrayFillAngle,
      base: center,
      preview: (p) => {
        const angles = polarArrayAngles(count, angleOf(sub(p, center))) ?? [];
        return [lineShape(center, p), ...rotated(angles.slice(0, previewItems)).flat()];
      },
    });
    if (a.type === 'option') return;
    const angles = polarArrayAngles(count, a.type === 'enter' ? TAU : a.value);
    if (angles) return addArrayCopies(ctx, ents, rotated(angles));
    ctx.message(sk.messages.arrayAngleInvalid);
  }
}

export const arrayTool: ToolDef = {
  id: 'array',
  names: ['POLE', 'ARRAY', 'AR'],
  label: sk.tools.array,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const maxItems = Math.max(1, Math.floor(MAX_ARRAY_OBJECTS / ents.length));
    const t = await ctx.getChoice({ prompt: sk.prompts.arrayType, options: [OPT_RECTANGULAR, OPT_POLAR] });
    if (t.type === 'option' && t.key === 'polar') await polarArray(ctx, ents, maxItems);
    else await rectangularArray(ctx, ents, maxItems);
  },
};

export const explodeTool: ToolDef = {
  id: 'explode',
  names: ['ROZLOZ', 'EXPLODE', 'X'],
  label: sk.tools.explode,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const parts = ents.map((e) => (e.kind === 'polyline' ? polylinePrimitives(e) : []));
    const before = ents.filter((_, i) => parts[i]!.length > 0);
    if (before.length) {
      const after = ents.flatMap((e, i) => parts[i]!.map((s) => makeEntity(s, ctx.newId(), e.layerId)));
      ctx.execute(new ReplaceEntities(before, after, sk.tools.explode));
      ctx.message(sk.messages.exploded(before.length, after.length));
    }
    if (before.length < ents.length) ctx.message(sk.messages.explodeSkipped(ents.length - before.length));
  },
};

/** Lines, arcs and open polylines have ends to join. */
const hasEnds = (e: Entity): e is CurveEntity =>
  e.kind === 'line' || e.kind === 'arc' || (e.kind === 'polyline' && !e.closed && e.vertices.length > 1);

export const joinTool: ToolDef = {
  id: 'join',
  names: ['SPOJ', 'JOIN', 'J'],
  label: sk.tools.join,
  async run(ctx) {
    const request = { prompt: sk.prompts.selectObjects, options: [OPT_TOLERANCE] };
    let sel = await ctx.getSelection(request);
    while (sel.type === 'option') {
      ctx.vars.joinTol = await askTolerance(ctx, sk.prompts.joinTolerance, ctx.vars.joinTol);
      sel = await ctx.getSelection({ ...request, resume: true });
    }
    const selected = resolveSelection(ctx, sel);
    if (!selected.length) return;
    const ents = selected.filter(hasEnds);
    const tol = ctx.vars.joinTol;
    if (tol > 0) ctx.message(sk.messages.usedTolerance(tol));
    const { chains, branches } = chainShapes(ents, tol);
    // A single open polyline whose ends meet becomes a closed one.
    const joined = chains.filter((c) => c.links.length > 1 || (c.closed && ents[c.links[0]!.index]!.kind === 'polyline'));
    if (joined.length) {
      const before = joined.flatMap((c) => c.links.map((l) => ents[l.index]!));
      // The first selected object of each chain gives its identity and layer (like AutoCAD's source object).
      const after = joined.map((c) =>
        withShape(ents[Math.min(...c.links.map((l) => l.index))]!, chainToPolyline(ents, c)),
      );
      ctx.execute(new ReplaceEntities(before, after, sk.tools.join));
      ctx.message(sk.messages.joined(before.length, joined.length, joined.filter((c) => c.closed).length));
      const separate = ents.length - before.length;
      if (separate) ctx.message(sk.messages.joinSeparate(separate));
    } else if (ents.length) ctx.message(sk.messages.joinNothing);
    if (branches.length) ctx.message(sk.messages.joinBranch(branches.length));
    if (ents.length < selected.length) ctx.message(sk.messages.joinSkipped(selected.length - ents.length));
  },
};

export const mirrorTool: ToolDef = {
  id: 'mirror',
  names: ['ZRKADLI', 'MIRROR', 'MI'],
  label: sk.tools.mirror,
  async run(ctx) {
    const ents = await selectEntities(ctx);
    if (!ents.length) return;
    const p1 = await ctx.getPoint({ prompt: sk.prompts.mirrorFirst });
    if (p1.type !== 'point') return;
    const a = p1.p;
    let b: Vec2;
    for (;;) {
      const p2 = await ctx.getPoint({
        prompt: sk.prompts.mirrorSecond,
        base: a,
        preview: (c) => [lineShape(a, c), ...ents.flatMap((e) => mirrorShape(e, a, c) ?? [])],
      });
      if (p2.type !== 'point') return;
      if (mirrorShape(ents[0]!, a, p2.p)) {
        b = p2.p;
        break;
      }
      ctx.message(sk.messages.zeroLength);
    }
    const mirrored = ents.map((e) => mirrorShape(e, a, b)!);
    const choice = await ctx.getChoice({ prompt: sk.prompts.mirrorErase, options: [OPT_YES, OPT_NO] });
    const eraseSource = choice.type === 'option' && choice.key === 'yes';
    if (eraseSource) {
      ctx.execute(new ReplaceEntities(ents, ents.map((e, i) => withShape(e, mirrored[i]!)), sk.tools.mirror));
    } else {
      ctx.execute(
        new AddEntities(
          ents.map((e, i) => makeEntity(mirrored[i]!, ctx.newId(), e.layerId)),
          sk.tools.mirror,
        ),
      );
    }
  },
};

export const offsetTool: ToolDef = {
  id: 'offset',
  names: ['ODSAD', 'OFFSET', 'O'],
  label: sk.tools.offset,
  async run(ctx) {
    let through = false;
    for (;;) {
      const r = await ctx.getDistance({ prompt: sk.prompts.offsetDistance(ctx.vars.offsetDist), options: [OPT_THROUGH] });
      if (r.type === 'option') through = true;
      else if (r.type === 'enter') {
        if (ctx.vars.offsetDist === null) return;
      } else if (!(r.value > EPS_POINT)) {
        ctx.message(sk.messages.invalidDistance);
        continue;
      } else ctx.vars.offsetDist = r.value;
      break;
    }
    const dist = ctx.vars.offsetDist ?? 0;
    for (;;) {
      const sel = await ctx.getEntity({ prompt: sk.prompts.offsetSelect, filter: isCurve });
      if (sel.type !== 'entity') return;
      const e = ctx.doc.entity(sel.id);
      if (!e || !isCurve(e)) continue;
      ctx.highlight([e.id]);
      const make = (c: Vec2): Shape | null => (through ? offsetThrough(e, c) : offsetTowards(e, dist, c));
      const side = await ctx.getPoint({
        prompt: through ? sk.prompts.offsetThroughPoint : sk.prompts.offsetSide,
        preview: (c) => {
          const s = make(c);
          return s ? [s] : [];
        },
      });
      ctx.highlight([]);
      if (side.type !== 'point') return;
      const s = make(side.p);
      if (!s) {
        ctx.message(sk.messages.offsetImpossible);
        continue;
      }
      ctx.execute(new AddEntities([makeEntity(s, ctx.newId(), e.layerId)], sk.tools.offset));
    }
  },
};

/** Visible curves other than the target (dimensions never act as cutting edges or boundaries). */
function otherCurves(ctx: ToolContext, target: Entity): CurveEntity[] {
  return [...ctx.doc.entities()].filter(
    (o): o is CurveEntity => o.id !== target.id && isCurve(o) && isVisible(ctx.doc, o),
  );
}

/** Visible curves other than the target whose bounding box meets the target's (cutting edges). */
function nearbyEdges(ctx: ToolContext, target: Entity): CurveEntity[] {
  const box = bboxExpand(bboxOfShape(target), EPS_POINT);
  return otherCurves(ctx, target).filter((o) => bboxIntersects(box, bboxOfShape(o)));
}

export const trimTool: ToolDef = {
  id: 'trim',
  names: ['ORIEZNI', 'TRIM', 'TR'],
  label: sk.tools.trim,
  async run(ctx) {
    let done = 0;
    for (;;) {
      const r = await ctx.getEntity({ prompt: sk.prompts.trimSelect, options: [OPT_UNDO], filter: isCurve });
      if (r.type === 'enter') return;
      if (r.type === 'option') {
        if (done > 0 && ctx.undoLast()) done--;
        else ctx.message(sk.messages.nothingToUndo);
        continue;
      }
      const e = ctx.doc.entity(r.id);
      if (!e || !isCurve(e)) continue;
      const res = trimShape(e, nearbyEdges(ctx, e), r.point);
      if (res.kind === 'none') {
        ctx.message(sk.messages.trimSingleCut);
        continue;
      }
      if (res.kind === 'erase') {
        ctx.execute(new RemoveEntities([e.id], sk.tools.trim));
        ctx.message(sk.messages.trimErased);
      } else {
        ctx.execute(
          new ReplaceEntities(
            [e],
            res.pieces.map((s) => makeEntity(s, ctx.newId(), e.layerId)),
            sk.tools.trim,
          ),
        );
      }
      done++;
    }
  },
};

export const extendTool: ToolDef = {
  id: 'extend',
  names: ['PREDLZ', 'EXTEND', 'EX'],
  label: sk.tools.extend,
  async run(ctx) {
    let done = 0;
    for (;;) {
      const r = await ctx.getEntity({ prompt: sk.prompts.extendSelect, options: [OPT_UNDO], filter: isCurve });
      if (r.type === 'enter') return;
      if (r.type === 'option') {
        if (done > 0 && ctx.undoLast()) done--;
        else ctx.message(sk.messages.nothingToUndo);
        continue;
      }
      const e = ctx.doc.entity(r.id);
      if (!e || !isCurve(e)) continue;
      const res = extendShape(e, otherCurves(ctx, e), r.point);
      if (!res.ok) {
        ctx.message(res.reason === 'notExtendable' ? sk.messages.extendNotExtendable : sk.messages.extendNoBoundary);
        continue;
      }
      ctx.execute(new ReplaceEntities([e], [withShape(e, res.shape)], sk.tools.extend));
      done++;
    }
  },
};

const FILLET_MESSAGES: Readonly<Record<FilletFailure, string>> = {
  collinear: sk.messages.filletCollinear,
  radiusTooLarge: sk.messages.filletRadiusTooLarge,
  noSolution: sk.messages.filletNoSolution,
};

/** Index of the polyline segment nearest to point p. */
export function segmentAt(e: Entity, p: Vec2): number {
  if (e.kind !== 'polyline') return 0;
  return Math.min(segmentCount(e) - 1, Math.floor(paramOf(e, p)));
}

/** Shared vertex of two segments of one polyline, or null when they are not adjacent. */
function sharedVertex(n: number, closed: boolean, i: number, j: number): number | null {
  if (Math.abs(i - j) === 1) return Math.max(i, j);
  if (closed && n > 2 && ((i === 0 && j === n - 1) || (j === 0 && i === n - 1))) return 0;
  return null;
}

export const filletTool: ToolDef = {
  id: 'fillet',
  names: ['ZAOBLI', 'FILLET', 'F'],
  label: sk.tools.fillet,
  async run(ctx) {
    ctx.message(sk.messages.filletCurrent(ctx.vars.filletRadius));
    for (;;) {
      const first = await ctx.getEntity({
        prompt: sk.prompts.filletFirst,
        options: [OPT_RADIUS, OPT_POLYLINE],
        filter: isCurve,
      });
      if (first.type === 'enter') return;
      if (first.type === 'option' && first.key === 'radius') {
        const r = await ctx.getDistance({ prompt: sk.prompts.filletRadius(ctx.vars.filletRadius) });
        if (r.type === 'number') {
          if (r.value < 0) ctx.message(sk.messages.invalidDistance);
          else ctx.vars.filletRadius = r.value;
        }
        continue;
      }
      if (first.type === 'option') {
        const pl = await ctx.getEntity({ prompt: sk.prompts.filletPolyline });
        if (pl.type !== 'entity') return;
        const e = ctx.doc.entity(pl.id);
        if (!e || e.kind !== 'polyline') {
          ctx.message(sk.messages.notPolyline);
          continue;
        }
        if (ctx.vars.filletRadius <= 0) {
          ctx.message(sk.messages.filletPolylineZeroRadius);
          return;
        }
        const res = filletPolylineVertices(e, ctx.vars.filletRadius);
        if (res.filleted > 0) {
          ctx.execute(new ReplaceEntities([e], [withShape(e, res.shape)], sk.tools.fillet));
          ctx.message(sk.messages.filletPolylineDone(res.filleted, res.skipped));
        } else if (res.skipped > 0) ctx.message(sk.messages.filletPolylineNoneFit(res.skipped));
        else ctx.message(sk.messages.filletPolylineNothing);
        return;
      }
      const ea = ctx.doc.entity(first.id);
      if (!ea) continue;
      ctx.highlight([ea.id]);
      const second = await ctx.getEntity({
        prompt: sk.prompts.filletSecond,
        filter: (e) => isCurve(e) && (e.id !== ea.id || e.kind === 'polyline'),
      });
      ctx.highlight([]);
      if (second.type !== 'entity') return;
      const eb = ctx.doc.entity(second.id);
      if (!eb) return;
      filletPair(ctx, ea, first.point, eb, second.point);
      return;
    }
  },
};

function filletPair(ctx: ToolContext, ea: Entity, pa: Vec2, eb: Entity, pb: Vec2): void {
  const r = ctx.vars.filletRadius;
  if (!isCurve(ea) || !isCurve(eb)) return ctx.message(sk.messages.filletUnsupported);
  if (ea.id === eb.id) {
    if (ea.kind !== 'polyline') return ctx.message(sk.messages.filletSameObject);
    const i = segmentAt(ea, pa);
    const j = segmentAt(ea, pb);
    const v = sharedVertex(segmentCount(ea), ea.closed, i, j);
    if (v === null) return ctx.message(sk.messages.filletSameObject);
    if (r <= 0) return; // adjacent segments already meet in a sharp corner
    const res = filletPolylineVertices(ea, r, [v]);
    if (res.filleted === 0) return ctx.message(sk.messages.filletRadiusTooLarge);
    ctx.execute(new ReplaceEntities([ea], [withShape(ea, res.shape)], sk.tools.fillet));
    return;
  }
  if (ea.kind === 'polyline' || eb.kind === 'polyline' || ea.kind === 'circle' || eb.kind === 'circle') {
    return ctx.message(sk.messages.filletUnsupported);
  }
  const res = filletPrimitives(ea, pa, eb, pb, r);
  if (!res.ok) return ctx.message(FILLET_MESSAGES[res.reason]);
  const after: Entity[] = [withShape(ea, res.first), withShape(eb, res.second)];
  if (res.arc) {
    // AutoCAD puts the fillet arc on the objects' layer when both share one, else on the current layer.
    const layer = ea.layerId === eb.layerId ? ea.layerId : ctx.layerId;
    after.push(makeEntity(res.arc, ctx.newId(), layer));
  }
  ctx.execute(new ReplaceEntities([ea, eb], after, sk.tools.fillet));
}
