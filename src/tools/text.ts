import { normalizeAngle, radToDeg } from '../geometry/angle';
import { lineShape, textShape, type TextShape } from '../geometry/shapes';
import type { Vec2 } from '../geometry/vec';
import { AddEntities, ReplaceEntities } from '../commands/entityCommands';
import { makeEntity, type Entity, type TextEntity } from '../model/entities';
import { sk } from '../i18n/sk';
import { positiveLength } from './modify';
import { OPT_ANGLE, OPT_HEIGHT } from './options';
import type { ToolContext, ToolDef } from './types';

/** Default value shown in a prompt: at most 4 decimals. */
const shown = (v: number): number => Number(v.toFixed(4));

const askHeight = (ctx: ToolContext, base: Vec2, def: number): Promise<number | null> =>
  positiveLength(ctx, { prompt: sk.prompts.textHeight(shown(def)), base, preview: (c) => [lineShape(base, c)] }, def);

async function askAngle(ctx: ToolContext, base: Vec2, def: number): Promise<number> {
  const r = await ctx.getAngle({ prompt: sk.prompts.textAngle(shown(radToDeg(def))), base, preview: (c) => [lineShape(base, c)] });
  return r.type === 'angle' ? normalizeAngle(r.value) : def;
}

export const textTool: ToolDef = {
  id: 'text',
  names: ['TEXT', 'DTEXT', 'DT'],
  label: sk.tools.text,
  async run(ctx) {
    const p = await ctx.getPoint({ prompt: sk.prompts.textPosition });
    if (p.type !== 'point') return;
    const height = await askHeight(ctx, p.p, ctx.vars.textHeight);
    if (height === null) return;
    ctx.vars.textHeight = height;
    const angle = (ctx.vars.textAngle = await askAngle(ctx, p.p, ctx.vars.textAngle));
    const make = (value: string) => textShape(p.p, height, angle, value);
    const r = await ctx.getText({ prompt: sk.prompts.textContent, preview: (value) => [make(value)] });
    if (r.type === 'text') ctx.execute(new AddEntities([makeEntity(make(r.value), ctx.newId(), ctx.layerId)], sk.tools.text));
  },
};

const isText = (e: Entity | undefined): e is TextEntity => e?.kind === 'text';

/** Asks for new content, height and angle; the unchanged parts keep their values. */
async function editText(ctx: ToolContext, e: TextEntity): Promise<TextShape> {
  let { height, angle, value } = e;
  for (;;) {
    const r = await ctx.getText({ prompt: sk.prompts.editTextContent, initial: value, options: [OPT_HEIGHT, OPT_ANGLE] });
    if (r.type !== 'enter' && r.value) value = r.value;
    if (r.type !== 'option') return textShape(e.pos, height, angle, value);
    if (r.key === 'height') height = (await askHeight(ctx, e.pos, height)) ?? height;
    else angle = await askAngle(ctx, e.pos, angle);
  }
}

export const editTextTool: ToolDef = {
  id: 'editText',
  names: ['UPRAVTEXT', 'TEXTEDIT', 'DDEDIT', 'ED'],
  label: sk.tools.editText,
  async run(ctx) {
    for (;;) {
      const sel = await ctx.getEntity({ prompt: sk.prompts.editTextSelect, filter: isText });
      if (sel.type !== 'entity') return;
      const e = ctx.doc.entity(sel.id);
      if (!isText(e)) continue;
      ctx.highlight([e.id]);
      const s = await editText(ctx, e);
      ctx.highlight([]);
      if (s.value !== e.value || s.height !== e.height || s.angle !== e.angle) {
        ctx.execute(new ReplaceEntities([e], [makeEntity(s, e.id, e.layerId)], sk.tools.editText));
      }
    }
  },
};
