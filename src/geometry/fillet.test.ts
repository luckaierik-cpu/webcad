import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcStartPoint, arcSweep } from './arc';
import { filletLines, filletPolylineVertices, filletPrimitives, trimOrExtendTo } from './fillet';
import { arcShape, lineShape, polylineShape, type ArcShape, type LineShape, type Primitive } from './shapes';
import { expectPoint, sortPoints } from './testutil';
import { distance, vec, type Vec2 } from './vec';

function ok(r: ReturnType<typeof filletLines>): { first: Primitive; second: Primitive; arc: ArcShape | null } {
  if (!r.ok) throw new Error(r.reason);
  return r;
}
const asLine = (p: Primitive): LineShape => {
  if (p.kind !== 'line') throw new Error(p.kind);
  return p;
};
function expectLine(p: Primitive, x1: number, y1: number, x2: number, y2: number): void {
  const l = asLine(p);
  expectPoint(l.p1, x1, y1);
  expectPoint(l.p2, x2, y2);
}
const arcEnds = (a: ArcShape): Vec2[] => sortPoints([arcStartPoint(a), arcEndPoint(a)]);

describe('filletLines', () => {
  const h = lineShape(vec(0, 0), vec(20, 0));
  const v = lineShape(vec(20, 0), vec(20, 10));

  it('R5 at a corner: trims both lines and adds a tangent quarter arc', () => {
    const r = ok(filletLines(h, vec(10, 0), v, vec(20, 5), 5));
    expectLine(r.first, 0, 0, 15, 0);
    expectLine(r.second, 20, 5, 20, 10);
    const a = r.arc!;
    expectPoint(a.center, 15, 5);
    expect(a.r).toBe(5);
    expect(arcSweep(a)).toBeCloseTo(Math.PI / 2, 12);
    const [e1, e2] = arcEnds(a);
    expectPoint(e1, 15, 0);
    expectPoint(e2, 20, 5);
  });

  it('R0 with crossing lines: trims to a sharp corner on the picked sides', () => {
    const a = lineShape(vec(-10, 0), vec(10, 0));
    const b = lineShape(vec(0, -10), vec(0, 10));
    const r = ok(filletLines(a, vec(-5, 0), b, vec(0, 5), 0));
    expect(r.arc).toBeNull();
    expectLine(r.first, -10, 0, 0, 0);
    expectLine(r.second, 0, 0, 0, 10);
  });

  it('R0 with a gap: extends both lines to their intersection', () => {
    const a = lineShape(vec(0, 0), vec(8, 0));
    const b = lineShape(vec(10, 3), vec(10, 10));
    const r = ok(filletLines(a, vec(2, 0), b, vec(10, 8), 0));
    expectLine(r.first, 0, 0, 10, 0);
    expectLine(r.second, 10, 0, 10, 10);
  });

  it('R>0 with crossing lines: the picks choose the quadrant', () => {
    const a = lineShape(vec(-10, 0), vec(10, 0));
    const b = lineShape(vec(0, -10), vec(0, 10));
    const r = ok(filletLines(a, vec(6, 0), b, vec(0, -6), 2));
    expectPoint(r.arc!.center, 2, -2);
    expectLine(r.first, 2, 0, 10, 0);
    expectLine(r.second, 0, -10, 0, -2);
  });

  it('parallel lines: semicircle with diameter = distance, at the end of the first line near the pick', () => {
    const a = lineShape(vec(0, 0), vec(10, 0));
    const b = lineShape(vec(2, 4), vec(14, 4)); // second line longer, offset in x
    const r = ok(filletLines(a, vec(9, 0), b, vec(5, 4), 99));
    expect(r.first).toEqual(a);
    const arc = r.arc!;
    expectPoint(arc.center, 10, 2);
    expect(arc.r).toBeCloseTo(2, 12);
    expect(arcSweep(arc)).toBeCloseTo(Math.PI, 12);
    expectPoint(arcStartPoint(arc), 10, 0);
    expectPoint(arcEndPoint(arc), 10, 4);
    // The arc bulges away from the lines (through (12,2)).
    expectPoint({ x: arc.center.x + arc.r, y: arc.center.y }, 12, 2);
    expectLine(r.second, 2, 4, 10, 4);
  });

  it('parallel lines: picking near the other end puts the arc there and extends line 2', () => {
    const a = lineShape(vec(0, 0), vec(10, 0));
    const b = lineShape(vec(3, -4), vec(14, -4));
    const r = ok(filletLines(a, vec(1, 0), b, vec(5, -4), 1));
    expectPoint(r.arc!.center, 0, -2);
    expectLine(r.second, 0, -4, 14, -4);
  });

  it('collinear lines cannot be filleted', () => {
    const a = lineShape(vec(0, 0), vec(5, 0));
    const b = lineShape(vec(7, 0), vec(12, 0));
    expect(filletLines(a, vec(1, 0), b, vec(10, 0), 2)).toEqual({ ok: false, reason: 'collinear' });
  });

  it('radius too large for the line length fails', () => {
    expect(filletLines(h, vec(10, 0), v, vec(20, 5), 15)).toEqual({ ok: false, reason: 'radiusTooLarge' });
  });

  it('radius exactly consuming the shorter line is accepted', () => {
    const r = ok(filletLines(h, vec(10, 0), v, vec(20, 5), 10));
    expectPoint(asLine(r.second).p1, 20, 10);
  });

  it('degenerate (zero-length) line fails', () => {
    expect(filletLines(lineShape(vec(1, 1), vec(1, 1)), vec(1, 1), v, vec(20, 5), 1).ok).toBe(false);
  });
});

describe('filletPrimitives – line and arc', () => {
  it('fillets a line with an arc it crosses', () => {
    const line = lineShape(vec(-10, 0), vec(10, 0));
    const arc = arcShape(vec(0, 0), 5, 0, Math.PI); // upper semicircle, meets the line at (±5,0)
    const r = filletPrimitives(line, vec(8, 0), arc, vec(3, 4), 1);
    if (!r.ok) throw new Error(r.reason);
    const f = r.arc!;
    expect(f.r).toBe(1);
    // Center 1 above the line and 1 outside the arc: |c| = 6.
    expect(f.center.y).toBeCloseTo(1, 9);
    expect(distance(f.center, vec(0, 0))).toBeCloseTo(6, 9);
    expect(f.center.x).toBeGreaterThan(0);
    const l = asLine(r.first);
    expect(l.p2).toEqual(vec(10, 0));
    expect(l.p1.x).toBeCloseTo(f.center.x, 9); // tangent point is the foot of the center
  });

  it('R0 between a line and an arc trims both to their intersection', () => {
    const line = lineShape(vec(-10, 0), vec(10, 0));
    const arc = arcShape(vec(0, 0), 5, 0, Math.PI);
    const r = filletPrimitives(line, vec(-8, 0), arc, vec(-3, 4), 0);
    if (!r.ok) throw new Error(r.reason);
    expect(r.arc).toBeNull();
    expectLine(r.first, -10, 0, -5, 0);
    const a = r.second;
    if (a.kind !== 'arc') throw new Error();
    expectPoint(arcEndPoint(a), -5, 0);
  });

  it('trimOrExtendTo extends an arc across 0/2π into its gap', () => {
    const arc = arcShape(vec(0, 0), 1, Math.PI / 2, (3 * Math.PI) / 2);
    const res = trimOrExtendTo(arc, vec(1, 0), vec(0, -1));
    if (!res || res.kind !== 'arc') throw new Error();
    expect(res.end).toBeCloseTo(0, 12);
  });
});

describe('filletPolylineVertices', () => {
  const rect = polylineShape(
    [
      { x: 0, y: 0, bulge: 0 },
      { x: 100, y: 0, bulge: 0 },
      { x: 100, y: 50, bulge: 0 },
      { x: 0, y: 50, bulge: 0 },
    ],
    true,
  );

  it('rectangle 100×50 with R5 on all corners (the M2 acceptance case)', () => {
    const r = filletPolylineVertices(rect, 5);
    expect(r.filleted).toBe(4);
    expect(r.skipped).toBe(0);
    const v = r.shape.vertices;
    expect(v).toHaveLength(8);
    expect(r.shape.closed).toBe(true);
    const b = Math.tan(Math.PI / 8);
    const expected = [
      [0, 5],
      [5, 0],
      [95, 0],
      [100, 5],
      [100, 45],
      [95, 50],
      [5, 50],
      [0, 45],
    ] as const;
    expected.forEach(([x, y], i) => expectPoint(v[i], x, y));
    for (const i of [0, 2, 4, 6]) expect(v[i]!.bulge).toBeCloseTo(b, 12);
    for (const i of [1, 3, 5, 7]) expect(v[i]!.bulge).toBe(0);
  });

  it('clockwise polyline gets negative bulges', () => {
    const cw = polylineShape([...rect.vertices].reverse(), true);
    const r = filletPolylineVertices(cw, 5);
    expect(r.filleted).toBe(4);
    expect(r.shape.vertices.filter((x) => x.bulge !== 0).every((x) => x.bulge < 0)).toBe(true);
  });

  it('radius equal to half the short side: tangent points meet, no zero-length segment remains', () => {
    const r = filletPolylineVertices(rect, 25);
    expect(r.filleted).toBe(4);
    expect(r.shape.vertices).toHaveLength(6);
  });

  it('segments too short for the radius are skipped and counted', () => {
    const r = filletPolylineVertices(rect, 30);
    expect(r.filleted).toBeLessThan(4);
    expect(r.skipped).toBeGreaterThan(0);
  });

  it('corners next to an arc segment are skipped; open ends are not corners', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0.5 },
        { x: 20, y: 0, bulge: 0 },
        { x: 20, y: 10, bulge: 0 },
      ],
      false,
    );
    const r = filletPolylineVertices(pl, 1);
    expect(r.skipped).toBe(2); // vertices 1 and 2 touch the arc
    expect(r.filleted).toBe(0);
  });

  it('rectangle with one rounded corner: the other three are rounded, tangent joins are not skipped', () => {
    const one = filletPolylineVertices(rect, 5, [1]).shape;
    const r = filletPolylineVertices(one, 5);
    expect(r.filleted).toBe(3);
    expect(r.skipped).toBe(0);
    expect(r.shape.vertices).toHaveLength(8);
    expect(r.shape.vertices.filter((v) => v.bulge !== 0)).toHaveLength(4);
    // Different radius on the remaining corners, and a clockwise polyline.
    expect(filletPolylineVertices(one, 10).filleted).toBe(3);
    const cw = filletPolylineVertices(polylineShape([...rect.vertices].reverse(), true), 5, [0]).shape;
    expect(filletPolylineVertices(cw, 5)).toMatchObject({ filleted: 3, skipped: 0 });
  });

  it('fully rounded polyline: nothing to fillet, nothing skipped', () => {
    const all = filletPolylineVertices(rect, 5).shape;
    const r = filletPolylineVertices(all, 5);
    expect(r).toMatchObject({ filleted: 0, skipped: 0 });
    expect(r.shape.vertices).toEqual(all.vertices);
  });

  it('single selected vertex only', () => {
    const r = filletPolylineVertices(rect, 5, [2]);
    expect(r.filleted).toBe(1);
    expect(r.shape.vertices).toHaveLength(5);
  });

  it('R0 changes nothing', () => {
    const r = filletPolylineVertices(rect, 0);
    expect(r.shape).toBe(rect);
    expect(r.filleted).toBe(0);
  });

  it('straight-through vertex (collinear) is neither filleted nor skipped', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 5, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
      ],
      false,
    );
    expect(filletPolylineVertices(pl, 1)).toMatchObject({ filleted: 0, skipped: 0 });
  });
});
