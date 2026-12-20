import { arcFrom3Points, arcFromStartCenterEnd } from '../geometry/arc';
import { polyVertex } from '../geometry/polyline';
import { circleShape, lineShape, polylineShape, type Shape } from '../geometry/shapes';
import { EPS_POINT } from '../geometry/tolerance';
import { distance, pointsEqual, vec, type Vec2 } from '../geometry/vec';
import { AddEntities } from '../commands/entityCommands';
import { makeEntity } from '../model/entities';
import { sk } from '../i18n/sk';
import { OPT_CENTER, OPT_CLOSE, OPT_DIAMETER, OPT_UNDO } from './options';
import { CancelError, type ToolContext, type ToolDef } from './types';

const add = (ctx: ToolContext, shape: Shape, label: string) =>
  ctx.execute(new AddEntities([makeEntity(shape, ctx.newId(), ctx.layerId)], label));

export const lineTool: ToolDef = {
  id: 'line',
  names: ['CIARA', 'LINE', 'L'],
  label: sk.tools.line,
  async run(ctx) {
    const first = await ctx.getPoint({ prompt: sk.prompts.lineFirst });
    if (first.type !== 'point') return;
    const chain: Vec2[] = [first.p];
    for (;;) {
      const from = chain[chain.length - 1]!;
      const segments = chain.length - 1;
      const r = await ctx.getPoint({
        prompt: sk.prompts.lineNext,
        base: from,
        options: segments >= 2 ? [OPT_CLOSE, OPT_UNDO] : [OPT_UNDO],
        preview: (c) => [lineShape(from, c)],
      });
      if (r.type === 'enter') return;
      if (r.type === 'option') {
        if (r.key === 'undo') {
          if (segments === 0) ctx.message(sk.messages.nothingToUndo);
          else {
            ctx.undoLast();
            chain.pop();
            ctx.setLastPoint(chain[chain.length - 1]!);
          }
        } else if (r.key === 'close') {
          add(ctx, lineShape(from, chain[0]!), sk.tools.line);
          return;
        }
        continue;
      }
      if (pointsEqual(from, r.p)) {
        ctx.message(sk.messages.zeroLength);
        continue;
      }
      add(ctx, lineShape(from, r.p), sk.tools.line);
      chain.push(r.p);
    }
  },
};

export const plineTool: ToolDef = {
  id: 'pline',
  names: ['LOMENA', 'PLINE', 'PL'],
  label: sk.tools.pline,
  async run(ctx) {
    const first = await ctx.getPoint({ prompt: sk.prompts.plineStart });
    if (first.type !== 'point') return;
    const pts: Vec2[] = [first.p];
    const commit = (closed: boolean) => {
      if (pts.length >= 2) add(ctx, polylineShape(pts.map((p) => polyVertex(p)), closed), sk.tools.pline);
    };
    try {
      for (;;) {
        const last = pts[pts.length - 1]!;
        const r = await ctx.getPoint({
          prompt: sk.prompts.plineNext,
          base: last,
          options: pts.length >= 3 ? [OPT_CLOSE, OPT_UNDO] : [OPT_UNDO],
          preview: (c) => [polylineShape([...pts, c].map((p) => polyVertex(p)), false)],
        });
        if (r.type === 'enter') {
          commit(false);
          return;
        }
        if (r.type === 'option') {
          if (r.key === 'undo') {
            if (pts.length > 1) {
              pts.pop();
              ctx.setLastPoint(pts[pts.length - 1]!);
            } else ctx.message(sk.messages.nothingToUndo);
          } else if (r.key === 'close') {
            if (pts.length < 3) ctx.message(sk.messages.needMorePoints);
            else {
              commit(true);
              return;
            }
          }
          continue;
        }
        if (pointsEqual(last, r.p)) {
          ctx.message(sk.messages.zeroLength);
          continue;
        }
        pts.push(r.p);
      }
    } catch (e) {
      // Like AutoCAD: Esc keeps the segments drawn so far.
      if (e instanceof CancelError) commit(false);
      throw e;
    }
  },
};

/** Closed 4-vertex polyline from two opposite corners (starting at the first corner). */
export function rectangleShape(a: Vec2, b: Vec2) {
  return polylineShape([polyVertex(a), polyVertex(vec(b.x, a.y)), polyVertex(b), polyVertex(vec(a.x, b.y))], true);
}

export const rectTool: ToolDef = {
  id: 'rect',
  names: ['OBDLZNIK', 'RECTANG', 'REC', 'RECTANGLE'],
  label: sk.tools.rect,
  async run(ctx) {
    const first = await ctx.getPoint({ prompt: sk.prompts.rectFirst });
    if (first.type !== 'point') return;
    const a = first.p;
    for (;;) {
      const r = await ctx.getPoint({ prompt: sk.prompts.rectSecond, base: a, preview: (c) => [rectangleShape(a, c)] });
      if (r.type !== 'point') return;
      if (Math.abs(r.p.x - a.x) < EPS_POINT || Math.abs(r.p.y - a.y) < EPS_POINT) {
        ctx.message(sk.messages.zeroSize);
        continue;
      }
      add(ctx, rectangleShape(a, r.p), sk.tools.rect);
      return;
    }
  },
};

export const circleTool: ToolDef = {
  id: 'circle',
  names: ['KRUZNICA', 'CIRCLE', 'C'],
  label: sk.tools.circle,
  async run(ctx) {
    const c = await ctx.getPoint({ prompt: sk.prompts.circleCenter });
    if (c.type !== 'point') return;
    const center = c.p;
    let diameterMode = false;
    for (;;) {
      const r = diameterMode
        ? await ctx.getDistance({
            prompt: sk.prompts.circleDiameter,
            base: center,
            preview: (q) => [circleShape(center, distance(center, q) / 2)],
          })
        : await ctx.getDistance({
            prompt: sk.prompts.circleRadius,
            base: center,
            options: [OPT_DIAMETER],
            preview: (q) => [circleShape(center, distance(center, q))],
          });
      if (r.type === 'option') {
        diameterMode = true;
        continue;
      }
      if (r.type !== 'number') return;
      const radius = diameterMode ? r.value / 2 : r.value;
      if (!(radius > 0)) {
        ctx.message(sk.messages.invalidNumber);
        continue;
      }
      add(ctx, circleShape(center, radius), sk.tools.circle);
      return;
    }
  },
};

export const arcTool: ToolDef = {
  id: 'arc',
  names: ['OBLUK', 'ARC', 'A'],
  label: sk.tools.arc,
  async run(ctx) {
    const s = await ctx.getPoint({ prompt: sk.prompts.arcStart, options: [OPT_CENTER] });
    let start: Vec2;
    let center: Vec2;
    if (s.type === 'option') {
      // Center → start → end.
      const c = await ctx.getPoint({ prompt: sk.prompts.arcCenter });
      if (c.type !== 'point') return;
      center = c.p;
      const st = await ctx.getPoint({ prompt: sk.prompts.arcStartAfterCenter, base: center, preview: (q) => [lineShape(c.p, q)] });
      if (st.type !== 'point') return;
      start = st.p;
    } else if (s.type === 'point') {
      start = s.p;
      const second = await ctx.getPoint({
        prompt: sk.prompts.arcSecond,
        base: start,
        options: [OPT_CENTER],
        preview: (q) => [lineShape(start, q)],
      });
      if (second.type === 'enter') return;
      if (second.type === 'point') {
        const mid = second.p;
        for (;;) {
          const e = await ctx.getPoint({
            prompt: sk.prompts.arcEnd,
            base: mid,
            preview: (q) => {
              const a = arcFrom3Points(start, mid, q);
              return a ? [a] : [lineShape(start, q)];
            },
          });
          if (e.type !== 'point') return;
          const a = arcFrom3Points(start, mid, e.p);
          if (!a) {
            ctx.message(sk.messages.collinear);
            continue;
          }
          add(ctx, a, sk.tools.arc);
          return;
        }
      }
      const c = await ctx.getPoint({ prompt: sk.prompts.arcCenter, base: start, preview: (q) => [lineShape(start, q)] });
      if (c.type !== 'point') return;
      center = c.p;
    } else return;

    for (;;) {
      const e = await ctx.getPoint({
        prompt: sk.prompts.arcEnd,
        base: center,
        preview: (q) => {
          const a = arcFromStartCenterEnd(start, center, q);
          return a ? [a, lineShape(center, q)] : [];
        },
      });
      if (e.type !== 'point') return;
      const a = arcFromStartCenterEnd(start, center, e.p);
      if (!a) {
        ctx.message(sk.messages.zeroLength);
        continue;
      }
      add(ctx, a, sk.tools.arc);
      return;
    }
  },
};
