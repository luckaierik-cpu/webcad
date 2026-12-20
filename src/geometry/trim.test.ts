import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcStartPoint } from './arc';
import { arcShape, circleShape, lineShape, polylineShape, type Shape } from './shapes';
import { cutPoints, trimShape } from './trim';
import { expectPoint } from './testutil';
import { vec } from './vec';

function pieces(r: ReturnType<typeof trimShape>): readonly Shape[] {
  if (r.kind !== 'pieces') throw new Error(`expected pieces, got ${r.kind}`);
  return r.pieces;
}

describe('trimShape – lines', () => {
  const target = lineShape(vec(0, 0), vec(10, 0));
  const v3 = lineShape(vec(3, -5), vec(3, 5));
  const v7 = lineShape(vec(7, -5), vec(7, 5));

  it('removes the middle part between two cutting edges', () => {
    const ps = pieces(trimShape(target, [v3, v7], vec(5, 0)));
    expect(ps).toEqual([lineShape(vec(0, 0), vec(3, 0)), lineShape(vec(7, 0), vec(10, 0))]);
  });
  it('removes an end part', () => {
    const ps = pieces(trimShape(target, [v3, v7], vec(9, 0.2)));
    expect(ps).toEqual([lineShape(vec(0, 0), vec(7, 0))]);
  });
  it('tangent: a line touching a circle is cut at the tangent point', () => {
    const c = circleShape(vec(5, 3), 3); // touches the target at (5,0)
    expect(cutPoints(target, [c])).toHaveLength(1);
    const ps = pieces(trimShape(target, [c], vec(8, 0)));
    expect(ps).toHaveLength(1);
    const l = ps[0]!;
    if (l.kind !== 'line') throw new Error();
    expectPoint(l.p1, 0, 0);
    expectPoint(l.p2, 5, 0);
  });
  it('endpoint: a cut lying exactly at the target endpoint is ignored → whole object erased', () => {
    const edge = lineShape(vec(10, -5), vec(10, 5)); // target ends on this edge
    expect(trimShape(target, [edge], vec(5, 0))).toEqual({ kind: 'erase' });
  });
  it('endpoint: the endpoint touch is ignored but a real interior cut is used', () => {
    const edge = lineShape(vec(10, -5), vec(10, 5));
    const ps = pieces(trimShape(target, [edge, v3], vec(6, 0)));
    expect(ps).toEqual([lineShape(vec(0, 0), vec(3, 0))]);
  });
  it('endpoint of the cutting edge: an edge ending on the target still cuts (T-junction)', () => {
    const stem = lineShape(vec(4, 0), vec(4, 6)); // starts exactly on the target
    const ps = pieces(trimShape(target, [stem], vec(2, 0)));
    expect(ps).toEqual([lineShape(vec(4, 0), vec(10, 0))]);
  });
  it('cut within tolerance of the endpoint is treated as the endpoint', () => {
    const edge = lineShape(vec(10 + 1e-8, -1), vec(10 + 1e-8, 1));
    expect(trimShape(target, [edge], vec(5, 0)).kind).toBe('erase');
  });
  it('no cutting edges → erase (AutoCAD quick trim)', () => {
    expect(trimShape(target, [], vec(5, 0))).toEqual({ kind: 'erase' });
  });
  it('parallel overlapping cutter gives no cut points', () => {
    expect(trimShape(target, [lineShape(vec(0, 0), vec(10, 0))], vec(5, 0)).kind).toBe('erase');
  });
});

describe('trimShape – circles and arcs', () => {
  const circle = circleShape(vec(0, 0), 5);

  it('circle cut twice becomes the arc opposite to the pick', () => {
    const edge = lineShape(vec(-10, 3), vec(10, 3)); // cuts at (±4, 3)
    const ps = pieces(trimShape(circle, [edge], vec(0, 5)));
    const a = ps[0]!;
    if (a.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(a), -4, 3);
    expectPoint(arcEndPoint(a), 4, 3);
    expect(a.r).toBe(5);
  });
  it('circle pick across the seam (angle 0) keeps the correct part', () => {
    const edge = lineShape(vec(3, -10), vec(3, 10)); // cuts at (3, ±4)
    const ps = pieces(trimShape(circle, [edge], vec(5, 0)));
    const a = ps[0]!;
    if (a.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(a), 3, 4);
    expectPoint(arcEndPoint(a), 3, -4);
  });
  it('tangent: a circle touched once by a tangent line cannot be trimmed', () => {
    const tangent = lineShape(vec(-10, 5), vec(10, 5));
    expect(trimShape(circle, [tangent], vec(0, 5))).toEqual({ kind: 'none', reason: 'singleCut' });
  });
  it('tangent + secant: the tangent point is one of the cuts', () => {
    const tangent = lineShape(vec(-10, 5), vec(10, 5)); // touches (0,5)
    const secant = lineShape(vec(-10, 0), vec(10, 0)); // cuts (±5,0)
    const ps = pieces(trimShape(circle, [tangent, secant], vec(3, 4)));
    const a = ps[0]!;
    if (a.kind !== 'arc') throw new Error();
    // Removed part is (5,0)→(0,5); kept arc runs from (0,5) CCW to (5,0).
    expectPoint(arcStartPoint(a), 0, 5);
    expectPoint(arcEndPoint(a), 5, 0);
  });
  it('arc cut at its endpoint only → erase; interior cut splits', () => {
    const arc = arcShape(vec(0, 0), 5, 0, Math.PI); // (5,0) → (-5,0)
    const atEnd = lineShape(vec(5, -1), vec(5, 1));
    expect(trimShape(arc, [atEnd], vec(0, 5)).kind).toBe('erase');
    const mid = lineShape(vec(0, -10), vec(0, 10));
    const ps = pieces(trimShape(arc, [mid], vec(-3, 4)));
    const a = ps[0]!;
    if (a.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(a), 5, 0);
    expectPoint(arcEndPoint(a), 0, 5);
  });
});

describe('trimShape – polylines', () => {
  const rect = polylineShape(
    [
      { x: 0, y: 0, bulge: 0 },
      { x: 10, y: 0, bulge: 0 },
      { x: 10, y: 10, bulge: 0 },
      { x: 0, y: 10, bulge: 0 },
    ],
    true,
  );
  it('closed polyline cut twice becomes an open polyline', () => {
    const edge = lineShape(vec(5, -5), vec(5, 15)); // cuts (5,0) and (5,10)
    const ps = pieces(trimShape(rect, [edge], vec(10, 5)));
    const p = ps[0]!;
    if (p.kind !== 'polyline') throw new Error();
    expect(p.closed).toBe(false);
    expect(p.vertices.map((v) => [v.x, v.y])).toEqual([
      [5, 10],
      [0, 10],
      [0, 0],
      [5, 0],
    ]);
  });
  it('open polyline split by one edge', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 10, y: 0, bulge: 0 },
        { x: 10, y: 10, bulge: 0 },
      ],
      false,
    );
    const ps = pieces(trimShape(pl, [lineShape(vec(5, -1), vec(5, 1))], vec(2, 0)));
    const p = ps[0]!;
    if (p.kind !== 'polyline') throw new Error();
    expect(p.vertices.map((v) => [v.x, v.y])).toEqual([
      [5, 0],
      [10, 0],
      [10, 10],
    ]);
  });
});
