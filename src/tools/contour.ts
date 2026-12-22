import { chainToPolyline, type ChainLink } from '../geometry/chain';
import { checkContours } from '../geometry/check';
import { analyzeContours, contourArea, contourContains, contourDirection, findContours, roleAtDepth, type ContourRole, type ContourShape } from '../geometry/contour';
import { findHoles } from '../geometry/holes';
import { isCurve } from '../geometry/shapes';
import { traceLoop } from '../geometry/trace';
import type { CurveEntity, EntityId } from '../model/entities';
import { isEditable } from '../model/query';
import { sk } from '../i18n/sk';
import { askTolerance } from './modify';
import { OPT_ALL, OPT_TOLERANCE } from './options';
import type { PromptOption, ToolContext, ToolDef } from './types';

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

export const holesTool: ToolDef = {
  id: 'holes',
  names: ['DIERY', 'HOLES'],
  label: sk.tools.holes,
  async run(ctx) {
    const curves = contourCurves(ctx);
    const groups = findHoles(curves, ctx.vars.contourTol).map((g) => ({
      size: shown(g.diameter, 3),
      ids: g.indices.map((i) => curves[i]!.id),
    }));
    if (!groups.length) return ctx.message(sk.messages.noHoles);
    const total = groups.reduce((sum, g) => sum + g.ids.length, 0);
    ctx.message(sk.messages.holesFound(total, groups.map((g) => sk.options.holes(g.ids.length, g.size)).join(', ')));
    // The diameter itself is the shortcut; a comma is accepted like in the drawing.
    const options: PromptOption[] = groups.map((g) => ({
      key: g.size,
      label: sk.options.holes(g.ids.length, g.size),
      shortcut: g.size,
      aliases: [g.size.replace('.', ',')],
    }));
    if (groups.length > 1) options.push(OPT_ALL);
    const selected = new Set<EntityId>();
    for (;;) {
      ctx.highlight([...selected]);
      const r = await ctx.getChoice({ prompt: sk.prompts.holesPick, options });
      if (r.type === 'enter') break;
      for (const g of groups) if (r.key === OPT_ALL.key || r.key === g.size) g.ids.forEach((id) => selected.add(id));
      ctx.message(sk.messages.holesSelected(selected.size));
    }
    ctx.select([...selected]);
  },
};

/** Problems written out one by one; the drawing marks all of them. */
const LISTED_PROBLEMS = 10;

/** Checks the drawing once: marks the problems and writes them to the history. */
function reportCheck(ctx: ToolContext, curves: readonly CurveEntity[]): void {
  const tol = ctx.vars.contourTol;
  const { problems, contours, open } = checkContours(curves, tol);
  const roles = analyzeContours(contours, tol).map((c) => c.role);
  const count = (role: ContourRole) => roles.filter((r) => r === role).length;
  ctx.message(sk.messages.checkContours(contours.length, count('outline'), count('pocket'), count('island'), open));
  ctx.mark(problems);
  if (!problems.length) return ctx.message(sk.messages.checkClean(tol));
  for (const p of problems.slice(0, LISTED_PROBLEMS)) {
    const size = p.size === undefined ? null : shown(p.size, 4);
    ctx.message(sk.messages.checkProblem(sk.problems[p.kind], size, shown(p.point.x, 3), shown(p.point.y, 3)));
  }
  if (problems.length > LISTED_PROBLEMS) ctx.message(sk.messages.checkMore(problems.length - LISTED_PROBLEMS));
  ctx.message(sk.messages.checkFound(problems.length));
}

export const checkTool: ToolDef = {
  id: 'check',
  names: ['KONTROLA', 'CHECK'],
  label: sk.tools.check,
  async run(ctx) {
    const curves = contourCurves(ctx);
    if (!curves.length) return ctx.message(sk.messages.checkNothing);
    for (;;) {
      reportCheck(ctx, curves);
      const r = await ctx.getChoice({ prompt: sk.prompts.checkDone, options: [OPT_TOLERANCE] });
      if (r.type === 'enter') return;
      ctx.vars.contourTol = await askTolerance(ctx, sk.prompts.contourTolerance, ctx.vars.contourTol);
    }
  },
};
