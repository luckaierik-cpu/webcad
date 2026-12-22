import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcLength, arcStartPoint } from './arc';
import { chainShapes, chainToPolyline, type Chain } from './chain';
import { polylinePrimitives } from './polyline';
import { arcShape, circleShape, lineShape, polylineShape, type Shape } from './shapes';
import { expectPoint } from './testutil';
import { distance, vec } from './vec';

const L = (x1: number, y1: number, x2: number, y2: number) => lineShape(vec(x1, y1), vec(x2, y2));
/** Compact form: "0 1r 2" = shapes 0, 1 (reversed), 2; "o" suffix = closed. */
const fmt = (c: Chain) => c.links.map((l) => `${l.index}${l.reversed ? 'r' : ''}`).join(' ') + (c.closed ? ' o' : '');
const run = (shapes: Shape[], tol?: number) => {
  const r = chainShapes(shapes, tol);
  return { chains: r.chains.map(fmt), branches: r.branches };
};
const xy = (s: Shape) => {
  if (s.kind !== 'polyline') throw new Error('not a polyline');
  return s.vertices.map((v) => [v.x, v.y]);
};
const TOL = 0.01;

describe('chainShapes: order and orientation', () => {
  it('empty input and a single line', () => {
    expect(run([])).toEqual({ chains: [], branches: [] });
    expect(run([L(0, 0, 1, 0)]).chains).toEqual(['0']);
  });
  it('lines in shuffled order', () => {
    expect(run([L(10, 0, 20, 0), L(0, 0, 10, 0), L(20, 0, 30, 0)]).chains).toEqual(['1 0 2']);
  });
  it('oppositely oriented lines are reversed; the first shape keeps its direction', () => {
    expect(run([L(0, 0, 10, 0), L(20, 0, 10, 0), L(20, 0, 30, 0)]).chains).toEqual(['0 1r 2']);
    expect(run([L(10, 0, 0, 0), L(10, 0, 20, 0)]).chains).toEqual(['1r 0']); // start to start
    expect(run([L(0, 0, 10, 0), L(20, 5, 10, 0)]).chains).toEqual(['0 1r']); // end to end
  });
  it('separate groups give separate chains', () => {
    expect(run([L(0, 0, 1, 0), L(50, 0, 51, 0), L(1, 0, 2, 0)]).chains).toEqual(['0 2', '1']);
  });
  it('arcs are traversed in both directions', () => {
    // Slot half: line, 180° arc (CCW from (10,0) to (10,4)), line back.
    const cap = arcShape(vec(10, 2), 2, -Math.PI / 2, Math.PI / 2);
    expect(run([L(0, 0, 10, 0), cap, L(10, 4, 0, 4)]).chains).toEqual(['0 1 2']);
    expect(run([L(0, 4, 10, 4), cap, L(10, 0, 0, 0)]).chains).toEqual(['0 1r 2']);
  });
  it('arc across 0/2π', () => {
    const a = arcShape(vec(0, 0), 5, 1.75 * Math.PI, 0.25 * Math.PI);
    const e = arcEndPoint(a);
    expect(run([a, L(e.x, e.y, 20, 20)]).chains).toEqual(['0 1']);
  });
  it('open polylines are chained as one piece', () => {
    const p = polylineShape([{ x: 10, y: 5, bulge: 0 }, { x: 5, y: 5, bulge: 1 }, { x: 0, y: 0, bulge: 0 }], false);
    expect(run([L(-5, 0, 0, 0), p]).chains).toEqual(['0 1r']);
  });
});

describe('chainShapes: closed loops', () => {
  const square = [L(0, 0, 10, 0), L(10, 10, 10, 0), L(10, 10, 0, 10), L(0, 0, 0, 10)];
  it('square with mixed orientation is one closed chain', () => {
    expect(run(square)).toEqual({ chains: ['0 1r 2 3r o'], branches: [] });
  });
  it('two pieces: arc and its chord', () => {
    expect(run([arcShape(vec(0, 0), 5, 0, Math.PI), L(-5, 0, 5, 0)]).chains).toEqual(['0 1 o']);
  });
  it('circle and closed polyline are closed chains of their own', () => {
    const tri = polylineShape([{ x: 0, y: 0, bulge: 0 }, { x: 4, y: 0, bulge: 0 }, { x: 0, y: 4, bulge: 0 }], true);
    expect(run([circleShape(vec(0, 0), 1), tri, L(0, 0, 9, 9)])).toEqual({ chains: ['0 o', '1 o', '2'], branches: [] });
  });
  it('an open polyline whose ends meet is closed', () => {
    const p = polylineShape([[0, 0], [4, 0], [0, 4], [0, 0]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0 })), false);
    expect(run([p]).chains).toEqual(['0 o']);
  });
  it('two identical lines are not a loop', () => {
    expect(run([L(0, 0, 10, 0), L(10, 0, 0, 0)]).chains).toEqual(['0', '1']);
  });
});

describe('chainShapes: branching', () => {
  it('three ends in one point: every chain stops there and the point is reported once', () => {
    const r = run([L(0, 0, 10, 0), L(10, 0, 20, 5), L(10, 0, 20, -5), L(20, 5, 30, 5)]);
    expect(r.chains).toEqual(['0', '1 3', '2']);
    expect(r.branches).toHaveLength(1);
    expectPoint(r.branches[0], 10, 0);
  });
  it('a tail on a closed square: the square is not guessed, it stays an open chain between branch ends', () => {
    const r = run([L(0, 0, 10, 0), L(10, 0, 10, 10), L(10, 10, 0, 10), L(0, 10, 0, 0), L(10, 0, 20, 0)]);
    expect(r.chains).toEqual(['1 2 3 0', '4']);
    expect(r.branches).toHaveLength(1);
  });
  it('a third end within the tolerance of an exact joint is a branch as well', () => {
    const shapes = [L(0, 0, 10, 0), L(10, 0, 20, 5), L(10.005, 0, 20, -5)];
    expect(run(shapes, TOL).chains).toEqual(['0', '1', '2']);
    expect(run(shapes, TOL).branches).toHaveLength(1);
    expect(run(shapes).chains).toEqual(['0 1', '2']);
    expect(run(shapes).branches).toEqual([]);
  });
  it('three ends that meet only within the tolerance (a–b and b–c close, a–c not)', () => {
    const r = run([L(0, 0, 10, 0), L(10.008, 0, 20, 5), L(10.016, 0, 20, -5)], TOL);
    expect(r.chains).toEqual(['0', '1', '2']);
    expect(r.branches).toHaveLength(1);
  });
  it('crossing lines and an end touching the middle of a line do not branch', () => {
    expect(run([L(0, 0, 10, 0), L(5, -5, 5, 5), L(3, 0, 3, 9)])).toEqual({ chains: ['0', '1', '2'], branches: [] });
  });
});

describe('chainShapes: gap tolerance', () => {
  const pair = (gap: number) => [L(0, 0, 10, 0), L(10 + gap, 0, 20, 0)];
  it('just below, at and just above the tolerance', () => {
    expect(run(pair(0.0099), TOL).chains).toEqual(['0 1']);
    expect(run(pair(0.01), TOL).chains).toEqual(['0 1']);
    expect(run(pair(0.0101), TOL).chains).toEqual(['0', '1']);
  });
  it('the gap is measured diagonally, not per axis', () => {
    expect(run([L(0, 0, 10, 0), L(10.007, 0.007, 20, 0)], TOL).chains).toEqual(['0 1']);
    expect(run([L(0, 0, 10, 0), L(10.008, 0.008, 20, 0)], TOL).chains).toEqual(['0', '1']);
  });
  it('default tolerance joins only identical points (EPS_POINT); smaller or invalid values fall back to it', () => {
    expect(run(pair(5e-7)).chains).toEqual(['0 1']);
    expect(run(pair(2e-6)).chains).toEqual(['0', '1']);
    for (const t of [0, -1, Number.NaN]) expect(run(pair(5e-7), t).chains).toEqual(['0 1']);
  });
  it('closes a loop over the last gap', () => {
    const sq = (gap: number) => [L(0, 0, 10, 0), L(10, 0, 10, 10), L(10, 10, 0, 10), L(0, 10, 0, gap)];
    expect(run(sq(0.0099), TOL).chains).toEqual(['0 1 2 3 o']);
    expect(run(sq(0.0101), TOL).chains).toEqual(['0 1 2 3']);
  });
  it('segments shorter than the tolerance are chained, neither lost nor taken for a branch or a loop', () => {
    const tiny = Array.from({ length: 20 }, (_, i) => L(i * 0.003, 0, (i + 1) * 0.003, 0));
    const all = tiny.map((_, i) => i).join(' ');
    expect(run(tiny, TOL)).toEqual({ chains: [all], branches: [] });
    // … also next to a gap.
    expect(run([...tiny, L(0.065, 0, 5, 0)], TOL)).toEqual({ chains: [`${all} 20`], branches: [] });
    expect(run([L(0, 0, 10, 0), L(10.006, 0, 10.01, 0), L(10.016, 0, 20, 0)], TOL)).toEqual({ chains: ['0 1 2'], branches: [] });
    expect(run([L(0, 0, 0.005, 0)], TOL).chains).toEqual(['0']);
  });
  it('large coordinates', () => {
    const o = 1e6;
    expect(run([L(o, o, o + 10, o), L(o + 20, o, o + 10.0099, o)], TOL).chains).toEqual(['0 1r']);
  });
  it('does not mutate the input', () => {
    const s = pair(0.005).map((l) => Object.freeze(l));
    const copy = structuredClone(s);
    chainShapes(Object.freeze(s), TOL);
    expect(s).toEqual(copy);
  });
  it('10 000 lines chain quickly (no quadratic search)', () => {
    const many = Array.from({ length: 10_000 }, (_, i) => L(i, i % 2, i + 1, (i + 1) % 2));
    const t0 = performance.now();
    expect(chainShapes(many, TOL).chains).toHaveLength(1);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe('chainToPolyline', () => {
  const join = (shapes: Shape[], tol?: number) => chainShapes(shapes, tol).chains.map((c) => chainToPolyline(shapes, c));

  it('open chain keeps the exact end points', () => {
    const [p] = join([L(0, 0, 10, 0), L(10, 7, 10, 0)]);
    expect(p!.closed).toBe(false);
    expect(xy(p!)).toEqual([[0, 0], [10, 0], [10, 7]]);
  });
  it('closed chain does not repeat the first vertex', () => {
    const [p] = join([L(0, 0, 10, 0), L(10, 0, 10, 10), L(0, 0, 10, 10)]);
    expect(p!.closed).toBe(true);
    expect(xy(p!)).toEqual([[0, 0], [10, 0], [10, 10]]);
  });
  it('arcs get a positive bulge along and a negative one against their direction', () => {
    const cap = arcShape(vec(10, 2), 2, -Math.PI / 2, Math.PI / 2);
    const [a] = join([L(0, 0, 10, 0), cap]);
    expect(a!.vertices[1]!.bulge).toBeCloseTo(1, 12);
    const [b] = join([L(0, 4, 10, 4), cap]);
    expect(b!.vertices[1]!.bulge).toBeCloseTo(-1, 12);
    for (const p of [a!, b!]) {
      const arc = polylinePrimitives(p)[1]!;
      if (arc.kind !== 'arc') throw new Error();
      expectPoint(arc.center, 10, 2);
      expect(arc.r).toBeCloseTo(2, 9);
      expect(arc.start).toBeCloseTo(1.5 * Math.PI, 9);
    }
  });
  it('a reversed polyline keeps its shape (bulges move and change sign)', () => {
    const p = polylineShape([{ x: 10, y: 0, bulge: 0.5 }, { x: 20, y: 0, bulge: 0 }, { x: 30, y: 5, bulge: 0 }], false);
    const [j] = join([L(40, 5, 30, 5), p]);
    expect(j!.vertices).toEqual([
      { x: 40, y: 5, bulge: 0 },
      { x: 30, y: 5, bulge: 0 },
      { x: 20, y: 0, bulge: -0.5 },
      { x: 10, y: 0, bulge: 0 },
    ]);
  });
  it('a gap is closed in its middle, also at the closing point of a loop', () => {
    const [p] = join([L(0, 0, 10, 0), L(10.008, 0, 20, 0)], TOL);
    expect(p!.vertices).toHaveLength(3);
    expectPoint(p!.vertices[1], 10.004, 0);
    const [c] = join([L(0, 0, 10, 0), L(10, 0, 10, 10), L(10, 10, 0, 0.008)], TOL);
    expect(c!.vertices).toHaveLength(3);
    expectPoint(c!.vertices[0], 0, 0.004);
  });
  it('arcs over 270° and arcs closing on themselves are split in two (bulge stays finite)', () => {
    const a = arcShape(vec(0, 0), 5, 0, (350 * Math.PI) / 180);
    const s = arcEndPoint(a);
    const [p] = join([a, L(s.x, s.y, 5, 0)]);
    expect(p!.closed).toBe(true);
    expect(p!.vertices).toHaveLength(3);
    const own = arcShape(vec(0, 0), 5, 0, 2 * Math.PI - 1e-4);
    expect(distance(arcStartPoint(own), arcEndPoint(own))).toBeLessThan(TOL);
    const [q] = join([own], TOL);
    expect(q!.closed).toBe(true);
    const len = polylinePrimitives(q!).reduce((n, x) => n + (x.kind === 'arc' ? arcLength(x) : 0), 0);
    expect(len).toBeCloseTo(10 * Math.PI, 2);
  });
  it('a circle becomes two half circles', () => {
    const [p] = join([circleShape(vec(1, 2), 3)]);
    expect(p).toEqual(polylineShape([{ x: 4, y: 2, bulge: 1 }, { x: -2, y: 2, bulge: 1 }], true));
  });
  it('a closed polyline is returned as it is', () => {
    const tri = polylineShape([{ x: 0, y: 0, bulge: 0.2 }, { x: 4, y: 0, bulge: 0 }, { x: 0, y: 4, bulge: 0 }], true);
    expect(join([tri])).toEqual([tri]);
  });
});
