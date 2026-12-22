import { lineShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { sk } from '../i18n/sk';
import { OPT_EXTENTS, OPT_WINDOW } from './options';
import type { ToolDef } from './types';

export const zoomTool: ToolDef = {
  id: 'zoom',
  keepsMarks: true,
  names: ['ZOOM', 'Z'],
  label: sk.tools.zoom,
  async run(ctx) {
    const r = await ctx.getPoint({ prompt: sk.prompts.zoomOption, options: [OPT_EXTENTS, OPT_WINDOW] });
    if (r.type === 'enter') return;
    if (r.type === 'option' && r.key === 'extents') {
      ctx.view.zoomExtents();
      return;
    }
    // Window: either chosen by option, or the first corner was picked directly (AutoCAD behaviour).
    let a = r.type === 'point' ? r.p : null;
    if (!a) {
      const p = await ctx.getPoint({ prompt: sk.prompts.zoomFirstCorner });
      if (p.type !== 'point') return;
      a = p.p;
    }
    const first = a;
    const b = await ctx.getPoint({
      prompt: sk.prompts.zoomSecondCorner,
      base: first,
      preview: (c) => [
        lineShape(first, vec(c.x, first.y)),
        lineShape(vec(c.x, first.y), c),
        lineShape(c, vec(first.x, c.y)),
        lineShape(vec(first.x, c.y), first),
      ],
    });
    if (b.type !== 'point') return;
    ctx.view.zoomWindow(first, b.p);
  },
};
