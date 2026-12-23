import { SetCam } from '../commands/camCommands';
import { EPS_POINT } from '../geometry/tolerance';
import { sk } from '../i18n/sk';
import { rectangleShape } from './draw';
import type { ToolContext, ToolDef } from './types';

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
