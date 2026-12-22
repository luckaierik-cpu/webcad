import { describe, expect, it } from 'vitest';
import { arcShape, circleShape, lineShape, polylineShape, type Shape } from './shapes';
import { shapeLength } from './chain';
import { sameCurve, traceLoop } from './trace';
import { vec } from './vec';

const line = (a: number, b: number, c: number, d: number) => lineShape(vec(a, b), vec(c, d));
const start = (index: number) => [{ index, reversed: false }];
const ids = (t: { path: readonly { index: number }[] }) => t.path.map((l) => l.index);
/** Square 10 × 10 of four lines, one of them drawn backwards. */
const square = [line(0, 0, 10, 0), line(10, 10, 10, 0), line(10, 10, 0, 10), line(0, 10, 0, 0)];

describe('shapeLength', () => {
  it('line, arc, circle, polyline with an arc', () => {
    expect(shapeLength(line(0, 0, 3, 4))).toBe(5);
    expect(shapeLength(arcShape(vec(0, 0), 2, 0, Math.PI))).toBeCloseTo(2 * Math.PI, 12);
    expect(shapeLength(circleShape(vec(0, 0), 2))).toBeCloseTo(4 * Math.PI, 12);
    expect(shapeLength(polylineShape([{ x: 0, y: 0, bulge: 1 }, { x: 2, y: 0, bulge: 0 }, { x: 2, y: 5, bulge: 0 }], false))).toBeCloseTo(Math.PI + 5, 12);
    expect(shapeLength(line(1, 1, 1, 1))).toBe(0);
  });
});

describe('sameCurve', () => {
  it('lines and polylines in either direction, arcs across 0°, circles', () => {
    expect(sameCurve(line(0, 0, 1, 0), line(1, 0, 0, 0))).toBe(true);
    expect(sameCurve(line(0, 0, 1, 0), line(0, 0, 2, 0))).toBe(false);
    expect(sameCurve(arcShape(vec(0, 0), 1, -0.5, 0.5), arcShape(vec(0, 0), 1, 2 * Math.PI - 0.5, 0.5))).toBe(true);
    expect(sameCurve(arcShape(vec(0, 0), 1, 0, 1), arcShape(vec(0, 0), 1, 1, 0))).toBe(false);
    expect(sameCurve(circleShape(vec(0, 0), 1), circleShape(vec(0, 0), 1))).toBe(true);
    expect(sameCurve(circleShape(vec(0, 0), 1), arcShape(vec(0, 0), 1, 0, 1))).toBe(false);
    const p = polylineShape([{ x: 0, y: 0, bulge: 0.5 }, { x: 2, y: 0, bulge: 0 }, { x: 2, y: 5, bulge: 0 }], false);
    const q = polylineShape([{ x: 2, y: 5, bulge: 0 }, { x: 2, y: 0, bulge: -0.5 }, { x: 0, y: 0, bulge: 0 }], false);
    expect(sameCurve(p, q)).toBe(true);
    expect(sameCurve(polylineShape([], false), polylineShape([], false))).toBe(false); // nothing to compare
  });
});

describe('traceLoop', () => {
  it('goes around from any edge, in the direction of that edge', () => {
    const t = traceLoop(square, start(1));
    expect(t).toEqual({ type: 'closed', path: [{ index: 1, reversed: false }, { index: 0, reversed: true }, { index: 3, reversed: true }, { index: 2, reversed: true }] });
    for (let i = 0; i < 4; i++) expect(traceLoop(square, start(i))).toMatchObject({ type: 'closed' });
  });

  it('single closed shapes; an open polyline whose ends meet; line and arc', () => {
    expect(traceLoop([circleShape(vec(0, 0), 1)], start(0)).type).toBe('closed');
    const u = polylineShape([{ x: 0, y: 0, bulge: 0 }, { x: 5, y: 0, bulge: 0 }, { x: 0, y: 5, bulge: 0 }, { x: 0, y: 0.005, bulge: 0 }], false);
    expect(traceLoop([u], start(0)).type).toBe('open');
    expect(traceLoop([u], start(0), 0.01).type).toBe('closed');
    expect(ids(traceLoop([line(-5, 0, 5, 0), arcShape(vec(0, 0), 5, 0, Math.PI)], start(0)))).toEqual([0, 1]);
  });

  it('stops at a branch and goes on along the chosen shape', () => {
    // Two squares sharing the edge 10,0–10,10.
    const s = [...square, line(10, 0, 20, 0), line(20, 0, 20, 10), line(20, 10, 10, 10)];
    const t = traceLoop(s, start(0));
    expect(t).toMatchObject({ type: 'branch', at: { x: 10, y: 0 }, next: [{ index: 1, reversed: true }, { index: 4, reversed: false }] });
    if (t.type !== 'branch') return;
    const big = traceLoop(s, [...t.path, t.next[1]!]);
    expect(ids(big)).toEqual([0, 4, 5, 6]);
    if (big.type !== 'branch') throw new Error('second branch expected');
    expect(ids(traceLoop(s, [...big.path, big.next.find((n) => n.index === 2)!]))).toEqual([0, 4, 5, 6, 2, 3]);
  });

  it('closing wins over a branch at the starting point', () => {
    const t = traceLoop([...square, line(0, 0, -10, -10)], start(0));
    expect(ids(t)).toEqual([0, 1, 2, 3]);
    expect(t.type).toBe('closed');
  });

  it('gaps: 0.005 closes with the tolerance 0.01, 0.5 is reported with its size', () => {
    const gap = (d: number) => [line(0, 0, 10, 0), line(10, d, 10, 10), line(10, 10, 0, 0)];
    expect(traceLoop(gap(0.005), start(0), 0.01).type).toBe('closed');
    const open = traceLoop(gap(0.5), start(0), 0.01);
    expect(open).toMatchObject({ type: 'open', at: { x: 10, y: 0 } });
    expect(open.type === 'open' && open.nearest).toBeCloseTo(0.5, 9);
    // The last gap is at the start of the path.
    const last = traceLoop(gap(0.5), start(1), 0.01);
    expect(last.type === 'open' && last.nearest).toBeCloseTo(0.5, 9);
    expect(traceLoop([line(0, 0, 1, 0)], start(0))).toMatchObject({ type: 'open', nearest: null });
  });

  it('an exact joint wins over a near one; a piece shorter than the tolerance is passed', () => {
    const s = [line(0, 0, 10, 0), line(10, 0, 10, 10), line(10.004, 0, 20, 0), line(10, 10, 0, 0)];
    expect(ids(traceLoop(s, start(0), 0.01))).toEqual([0, 1, 3]);
    const short = [line(0, 0, 10, 0), line(10, 0, 10, 0.004), line(10, 0.004, 10, 10), line(10, 10, 0, 0)];
    expect(ids(traceLoop(short, start(0), 0.01))).toEqual([0, 1, 2, 3]);
    expect(traceLoop(short, start(1), 0.01).type).toBe('closed');
  });

  it('duplicates are taken once and are not a branch or a loop', () => {
    const s: Shape[] = [...square, line(10, 0, 10, 10), line(10, 0, 0, 0)];
    expect(ids(traceLoop(s, start(0)))).toEqual([0, 1, 2, 3]);
    expect(traceLoop([line(0, 0, 5, 0), line(5, 0, 0, 0)], start(0))).toMatchObject({ type: 'open', nearest: null });
  });

  it('a start that is not part of the loop ends open', () => {
    const t = traceLoop([line(-5, -5, 0, 0), ...square], start(0));
    expect(t.type).toBe('branch');
    if (t.type !== 'branch') return;
    expect(traceLoop([line(-5, -5, 0, 0), ...square], [...t.path, t.next[0]!])).toMatchObject({ type: 'open', at: { x: 0, y: 0 } });
    expect(() => traceLoop(square, [])).toThrow();
  });
});
