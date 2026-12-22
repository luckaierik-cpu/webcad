import { chainToPolyline, type ChainLink } from '../geometry/chain';
import { contourArea, contourContains, contourDirection, findContours, roleAtDepth, type ContourRole, type ContourShape } from '../geometry/contour';
import { isCurve } from '../geometry/shapes';
import { traceLoop } from '../geometry/trace';
import type { CurveEntity, EntityId } from '../model/entities';
import { isEditable } from '../model/query';
import { sk } from '../i18n/sk';
import { askTolerance } from './modify';
import { OPT_TOLERANCE } from './options';
import type { ToolContext, ToolDef } from './types';

/** Number for a message: at most the given decimals, no trailing zeros. */
const shown = (v: number, decimals: number): string => String(Number(v.toFixed(decimals)) + 0);

/** Curves that can be selected; texts and dimensions are never part of a contour. */
const contourCurves = (ctx: ToolContext): CurveEntity[] =>
  [...ctx.doc.entities()].filter((e): e is CurveEntity => isCurve(e) && isEditable(ctx.doc, e));

/** Follows the loop from the picked curve, asking at branches. Null when it is open or was given up. */
async function pickLoop(ctx: ToolContext, curves: readonly CurveEntity[], start: EntityId, done: ReadonlySet<EntityId>): Promise<readonly ChainLink[] | null> {
  const idOf = (l: ChainLink) => curves[l.index]!.id;
  let path: readonly ChainLink[] = [{ index: curves.findIndex((e) => e.id === start), reversed: false }];
  for (;;) {
    const t = traceLoop(curves, path, ctx.vars.contourTol);
    if (t.type === 'closed') return t.path;
    if (t.type === 'open') {
      ctx.mark([{ kind: 'end', point: t.at }]);
      ctx.message(sk.messages.contourOpen(shown(t.at.x, 3), shown(t.at.y, 3), t.nearest === null ? null : shown(t.nearest, 4)));
      return null;
    }
    ctx.highlight([...done, ...t.path.map(idOf)]);
    ctx.mark([{ kind: 'branch', point: t.at }]);
    const ways = new Map(t.next.map((l) => [idOf(l), l]));
    try {
      const r = await ctx.getEntity({ prompt: sk.prompts.contourBranch(ways.size), filter: (e) => ways.has(e.id) });
      const way = r.type === 'entity' ? ways.get(r.id) : undefined;
      if (!way) {
        ctx.message(sk.messages.contourSkipped);
        return null;
      }
      path = [...t.path, way];
    } finally {
      ctx.mark([]);
    }
  }
}

/** Role of a loop among all closed contours of the drawing. */
function roleOf(curves: readonly CurveEntity[], loop: ContourShape, own: ReadonlySet<number>, tol: number): ContourRole {
  const others = findContours(curves, tol).contours.filter((c) => !c.source.some((i) => own.has(i)));
  return roleAtDepth(others.filter((c) => contourContains(c.shape, loop, tol)).length);
}

export const contourTool: ToolDef = {
  id: 'contour',
  names: ['KONTURA', 'CONTOUR'],
  label: sk.tools.contour,
  async run(ctx) {
    const selected = new Set<EntityId>();
    let loops = 0;
    for (;;) {
      ctx.highlight([...selected]);
      const r = await ctx.getEntity({ prompt: sk.prompts.contourPick, options: [OPT_TOLERANCE], filter: isCurve });
      if (r.type === 'enter') break;
      if (r.type === 'option') {
        ctx.vars.contourTol = await askTolerance(ctx, sk.prompts.contourTolerance, ctx.vars.contourTol);
        continue;
      }
      ctx.mark([]);
      const curves = contourCurves(ctx);
      const path = await pickLoop(ctx, curves, r.id, selected);
      if (!path) continue;
      const only = path.length === 1 ? curves[path[0]!.index]! : null;
      const shape = only?.kind === 'circle' ? only : chainToPolyline(curves, { links: path, closed: true });
      const role = roleOf(curves, shape, new Set(path.map((l) => l.index)), ctx.vars.contourTol);
      // Separate objects have no common direction; only a polyline has one of its own.
      const direction = only?.kind === 'polyline' ? contourDirection(shape) : null;
      ctx.message(
        sk.messages.contourFound(sk.contourRoles[role], shown(Math.abs(contourArea(shape)), 2), path.length, direction && sk.contourDirections[direction]),
      );
      const before = selected.size;
      for (const l of path) selected.add(curves[l.index]!.id);
      if (selected.size > before) loops++;
    }
    if (!selected.size) return;
    ctx.message(sk.messages.contoursSelected(loops, selected.size));
    ctx.select([...selected]);
  },
};
