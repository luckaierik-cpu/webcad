import { holeRefs, holeSizes, newDrillOperation } from '../cam/drill';
import { SetCam } from '../commands/camCommands';
import { EPS_POINT } from '../geometry/tolerance';
import { DRILL_CYCLES, nextCamId, putOperation } from '../model/cam';
import type { CircleEntity } from '../model/entities';
import { sk } from '../i18n/sk';
import { rectangleShape } from './draw';
import type { PromptOption, ToolContext, ToolDef } from './types';

/** Asks for a Z height; null on Enter. */
async function askZ(ctx: ToolContext, prompt: string): Promise<number | null> {
  const r = await ctx.getNumber({ prompt });
  return r.type === 'number' ? r.value : null;
}

/** Raw part: two corners in the drawing, then the top and bottom height from the program zero. */
export const stockTool: ToolDef = {
  id: 'stock',
  names: ['POLOTOVAR', 'STOCK'],
  label: sk.tools.stock,
  async run(ctx) {
    const a = await ctx.getPoint({ prompt: sk.prompts.stockFirst });
    if (a.type !== 'point') return;
    for (;;) {
      const b = await ctx.getPoint({ prompt: sk.prompts.stockSecond, preview: (c) => [rectangleShape(a.p, c)] });
      if (b.type !== 'point') return;
      if (Math.abs(b.p.x - a.p.x) < EPS_POINT || Math.abs(b.p.y - a.p.y) < EPS_POINT) {
        ctx.message(sk.messages.zeroSize);
        continue;
      }
      const top = await askZ(ctx, sk.prompts.stockTop);
      if (top === null) return;
      for (;;) {
        const bottom = await askZ(ctx, sk.prompts.stockBottom);
        if (bottom === null) return;
        if (bottom >= top - EPS_POINT) {
          ctx.message(sk.messages.stockZOrder);
          continue;
        }
        const min = { x: Math.min(a.p.x, b.p.x), y: Math.min(a.p.y, b.p.y), z: bottom };
        const max = { x: Math.max(a.p.x, b.p.x), y: Math.max(a.p.y, b.p.y), z: top };
        ctx.execute(new SetCam({ ...ctx.doc.cam, stock: { min, max } }, sk.tools.stock));
        ctx.message(sk.messages.stockSet(sk.cam.stockValue({ min, max })));
        return;
      }
    }
  },
};

/** Program zero (X0 Y0) in the drawing. */
export const datumTool: ToolDef = {
  id: 'datum',
  names: ['NULOVYBOD', 'DATUM'],
  label: sk.tools.datum,
  async run(ctx) {
    const r = await ctx.getPoint({ prompt: sk.prompts.datum });
    if (r.type !== 'point') return;
    ctx.execute(new SetCam({ ...ctx.doc.cam, datum: r.p }, sk.tools.datum));
    ctx.message(sk.messages.datumSet(sk.cam.datumValue(r.p)));
  },
};

const CYCLE_OPTIONS: readonly PromptOption[] = DRILL_CYCLES.map((c) => ({
  key: String(c),
  label: sk.cam.cycles[c],
  shortcut: String(c),
}));

/** Drilling operation from the selected circles (usually by DIERY); its values are entered in the panel. */
export const drillTool: ToolDef = {
  id: 'drill',
  names: ['VRTANIE', 'DRILL'],
  label: sk.tools.drill,
  async run(ctx) {
    const sel = await ctx.getSelection({ prompt: sk.prompts.drillHoles });
    if (sel.type !== 'selection') return ctx.message(sk.messages.drillNoHoles);
    const circles = sel.ids.map((id) => ctx.doc.entity(id)).filter((e): e is CircleEntity => e?.kind === 'circle');
    if (!circles.length) return ctx.message(sk.messages.drillNoHoles);
    const holes = holeRefs(circles);
    ctx.highlight(holes.map((h) => h.entityId));
    ctx.message(sk.messages.drillHoles(sk.cam.holes(holeSizes(holes))));
    const skipped = sel.ids.length - circles.length;
    if (skipped) ctx.message(sk.messages.drillSkipped(skipped));
    if (holes.length < circles.length) ctx.message(sk.messages.drillSamePlace(circles.length - holes.length));
    const r = await ctx.getChoice({ prompt: sk.prompts.drillCycle, options: CYCLE_OPTIONS });
    const cycle = r.type === 'option' ? DRILL_CYCLES.find((c) => String(c) === r.key) : undefined;
    if (!cycle) return;
    const { cam } = ctx.doc;
    ctx.execute(new SetCam(putOperation(cam, newDrillOperation(nextCamId(cam.operations, 'o'), cycle, holes)), sk.tools.drill));
    ctx.message(sk.messages.drillAdded(sk.cam.cycles[cycle]));
    ctx.view.openOperations();
  },
};
