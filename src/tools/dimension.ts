import {
  autoLinearRotation,
  diameterDimension,
  dimensionText,
  dimensionValue,
  radiusDimension,
} from '../geometry/dimension';
import { polylineSegment } from '../geometry/polyline';
import { dimensionShape, lineShape, type ArcShape, type CircleShape, type DimensionShape } from '../geometry/shapes';
import { EPS_POINT } from '../geometry/tolerance';
import { distance, type Vec2 } from '../geometry/vec';
import { AddEntities } from '../commands/entityCommands';
import { makeEntity, type Entity } from '../model/entities';
import { sk } from '../i18n/sk';
import { segmentAt } from './modify';
import { OPT_HORIZONTAL, OPT_VERTICAL } from './options';
import type { ToolContext, ToolDef } from './types';

/** Adds a dimension on the current layer; refuses a zero measurement. */
function addDimension(ctx: ToolContext, d: DimensionShape, label: string): boolean {
  if (dimensionValue(d) < EPS_POINT) {
    ctx.message(sk.messages.dimZero);
    return false;
  }
  ctx.execute(new AddEntities([makeEntity(d, ctx.newId(), ctx.layerId)], label));
  ctx.message(sk.messages.dimCreated(dimensionText(d)));
  return true;
}

/** Asks for the two extension line origins; null when cancelled with Enter. */
async function twoPoints(ctx: ToolContext): Promise<[Vec2, Vec2] | null> {
  const a = await ctx.getPoint({ prompt: sk.prompts.dimFirst });
  if (a.type !== 'point') return null;
  for (;;) {
    const b = await ctx.getPoint({ prompt: sk.prompts.dimSecond, base: a.p, preview: (c) => [lineShape(a.p, c)] });
    if (b.type !== 'point') return null;
    if (distance(a.p, b.p) < EPS_POINT) {
      ctx.message(sk.messages.zeroLength);
      continue;
    }
    return [a.p, b.p];
  }
}

const isStraight = (e: Entity) => e.kind === 'line' || e.kind === 'polyline';

/** Endpoints of a line or of the straight polyline segment under the pick point. */
function straightAt(e: Entity, p: Vec2): [Vec2, Vec2] | null {
  if (e.kind === 'line') return [e.p1, e.p2];
  if (e.kind !== 'polyline') return null;
  const seg = polylineSegment(e, segmentAt(e, p));
  return seg && seg.kind === 'line' ? [seg.p1, seg.p2] : null;
}

/**
 * Extension line origins for KOTALIN: two points, or Enter at the first prompt and a picked line /
 * straight polyline segment (AutoCAD "<select object>"). Null when cancelled.
 */
async function linearOrigins(ctx: ToolContext): Promise<[Vec2, Vec2] | null> {
  const a = await ctx.getPoint({ prompt: sk.prompts.dimFirstOrSelect });
  if (a.type === 'point') {
    for (;;) {
      const b = await ctx.getPoint({ prompt: sk.prompts.dimSecond, base: a.p, preview: (c) => [lineShape(a.p, c)] });
      if (b.type !== 'point') return null;
      if (distance(a.p, b.p) >= EPS_POINT) return [a.p, b.p];
      ctx.message(sk.messages.zeroLength);
    }
  }
  if (a.type !== 'enter') return null;
  for (;;) {
    const sel = await ctx.getEntity({ prompt: sk.prompts.dimSelectObject, filter: isStraight });
    if (sel.type !== 'entity') return null;
    const e = ctx.doc.entity(sel.id);
    const ends = e ? straightAt(e, sel.point) : null;
    if (!e || !ends) {
      ctx.message(sk.messages.dimNotStraight);
      continue;
    }
    ctx.highlight([e.id]);
    return ends;
  }
}

export const dimLinearTool: ToolDef = {
  id: 'dimLinear',
  names: ['KOTALIN', 'DIMLINEAR', 'DLI'],
  label: sk.tools.dimLinear,
  async run(ctx) {
    const pts = await linearOrigins(ctx);
    if (!pts) return;
    const [p1, p2] = pts;
    // Horizontal / vertical follows the cursor (AutoCAD); H / V fixes the direction.
    let forced: number | null = null;
    const make = (loc: Vec2) => dimensionShape('linear', p1, p2, loc, forced ?? autoLinearRotation(p1, p2, loc));
    for (;;) {
      const r = await ctx.getPoint({
        prompt: sk.prompts.dimLocation,
        options: [OPT_HORIZONTAL, OPT_VERTICAL],
        preview: (c) => [make(c)],
      });
      if (r.type === 'enter') return;
      if (r.type === 'option') {
        forced = r.key === 'vertical' ? Math.PI / 2 : 0;
        continue;
      }
      if (addDimension(ctx, make(r.p), sk.tools.dimLinear)) return;
    }
  },
};

export const dimAlignedTool: ToolDef = {
  id: 'dimAligned',
  names: ['KOTAZAR', 'DIMALIGNED', 'DAL'],
  label: sk.tools.dimAligned,
  async run(ctx) {
    const pts = await twoPoints(ctx);
    if (!pts) return;
    const make = (loc: Vec2) => dimensionShape('aligned', pts[0], pts[1], loc);
    const r = await ctx.getPoint({ prompt: sk.prompts.dimLocation, preview: (c) => [make(c)] });
    if (r.type === 'point') addDimension(ctx, make(r.p), sk.tools.dimAligned);
  },
};

const isRound = (e: Entity) => e.kind === 'circle' || e.kind === 'arc' || e.kind === 'polyline';

/** Circle, arc, or the arc segment of a polyline under the pick point. */
function curveAt(e: Entity, p: Vec2): CircleShape | ArcShape | null {
  if (e.kind === 'circle' || e.kind === 'arc') return e;
  if (e.kind !== 'polyline') return null;
  const seg = polylineSegment(e, segmentAt(e, p));
  return seg && seg.kind === 'arc' ? seg : null;
}

function radialTool(
  id: string,
  names: readonly string[],
  label: string,
  make: (c: CircleShape | ArcShape, loc: Vec2) => DimensionShape,
): ToolDef {
  return {
    id,
    names,
    label,
    async run(ctx) {
      for (;;) {
        const sel = await ctx.getEntity({ prompt: sk.prompts.dimSelectCurve, filter: isRound });
        if (sel.type !== 'entity') return;
        const e = ctx.doc.entity(sel.id);
        const curve = e ? curveAt(e, sel.point) : null;
        if (!e || !curve) {
          ctx.message(sk.messages.dimNotCurve);
          continue;
        }
        ctx.highlight([e.id]);
        const r = await ctx.getPoint({ prompt: sk.prompts.dimTextLocation, preview: (c) => [make(curve, c)] });
        ctx.highlight([]);
        if (r.type === 'point') addDimension(ctx, make(curve, r.p), label);
        return;
      }
    },
  };
}

export const dimRadiusTool = radialTool('dimRadius', ['KOTAPOL', 'DIMRADIUS', 'DRA'], sk.tools.dimRadius, radiusDimension);
export const dimDiameterTool = radialTool(
  'dimDiameter',
  ['KOTAPRIEM', 'DIMDIAMETER', 'DDI'],
  sk.tools.dimDiameter,
  diameterDimension,
);
