import { describe, expect, it } from 'vitest';
import { checkContours, overlapPoint } from './check';
import { arcShape, circleShape, lineShape, polylineShape, type Shape } from './shapes';
import { filletPolylineVertices } from './fillet';
import { rotateShape } from './transform';
import { vec } from './vec';

const line = (a: number, b: number, c: number, d: number) => lineShape(vec(a, b), vec(c, d));
const poly = (closed: boolean, ...pts: [number, number][]) => polylineShape(pts.map(([x, y]) => ({ x, y, bulge: 0 })), closed);
const problems = (s: readonly Shape[], tol?: number) => checkContours(s, tol).problems;
const brief = (s: readonly Shape[], tol?: number) =>
  problems(s, tol).map((p) => [p.kind, Number(p.point.x.toFixed(4)) + 0, Number(p.point.y.toFixed(4)) + 0]);
/** Triangle of lines with a gap d at 10,0. */
const triangle = (d: number) => [line(0, 0, 10, 0), line(10, d, 10, 10), line(10, 10, 0, 0)];

describe('overlapPoint', () => {
  it('lines: partly, inside, opposite, only touching, parallel, crossing', () => {
    expect(overlapPoint(line(0, 0, 10, 0), line(6, 0, 20, 0))).toEqual({ x: 8, y: 0 });
    expect(overlapPoint(line(0, 0, 10, 0), line(6, 0, 4, 0))).toEqual({ x: 5, y: 0 });
    expect(overlapPoint(line(0, 0, 10, 0), line(10, 0, 20, 0))).toBeNull();
    expect(overlapPoint(line(0, 0, 10, 0), line(0, 0.1, 10, 0.1))).toBeNull();
    expect(overlapPoint(line(0, 0, 10, 0), line(5, -5, 5, 5))).toBeNull();
    expect(overlapPoint(line(1, 1, 1, 1), line(0, 0, 10, 10))).toBeNull();
    expect(overlapPoint(line(0, 0, 10, 0), circleShape(vec(5, 0), 1))).toBeNull();
    expect(overlapPoint(circleShape(vec(5, 0), 1), line(0, 0, 10, 0))).toBeNull();
  });

  it('arcs and circles: across 0°, touching ends, other radius', () => {
    const c = circleShape(vec(0, 0), 5);
    const a = arcShape(vec(0, 0), 5, -1, 1);
    expect(overlapPoint(c, c)).not.toBeNull();
    const p = overlapPoint(a, c)!;
    expect([p.x, p.y]).toEqual([expect.closeTo(5, 9), expect.closeTo(0, 9)]);
    const q = overlapPoint(a, arcShape(vec(0, 0), 5, 0.5, 2))!;
    expect(Math.atan2(q.y, q.x)).toBeCloseTo(0.75, 9);
    expect(overlapPoint(a, arcShape(vec(0, 0), 5, 1, 2 * Math.PI - 1))).toBeNull();
    expect(overlapPoint(a, arcShape(vec(0, 0), 5.1, -1, 1))).toBeNull();
    expect(overlapPoint(a, arcShape(vec(1, 0), 5, -1, 1))).toBeNull();
  });
});

describe('checkContours: gaps, ends, branches', () => {
  it('0.005 mm is joined with the tolerance 0.01, 0.5 mm is a gap with its size and place', () => {
    expect(problems(triangle(0.005), 0.01)).toEqual([]);
    expect(checkContours(triangle(0.005), 0.01)).toMatchObject({ open: 0, contours: [{ closed: true }] });
    const [p, ...rest] = problems(triangle(0.5), 0.01);
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ kind: 'gap', point: { x: 10, y: 0.25 } });
    expect(p!.size).toBeCloseTo(0.5, 9);
    expect(problems(triangle(0.005)).map((x) => x.kind)).toEqual(['gap']);
  });

  it('ends more than 1 mm apart are loose; a short line is not its own gap', () => {
    expect(brief(triangle(1.5), 0.01).sort()).toEqual([['end', 10, 0], ['end', 10, 1.5]]);
    expect(brief([line(0, 0, 0.5, 0)], 0.01)).toEqual([['end', 0, 0], ['end', 0.5, 0]]);
    // An almost closed polyline.
    expect(brief([poly(false, [0, 0], [10, 0], [10, 10], [0, 10], [0, 0.4])], 0.01)).toEqual([['gap', 0, 0.2]]);
  });

  it('each end is used in one gap, the nearest first', () => {
    const r = problems([line(0, 0, 10, 0), line(10.2, 0, 20, 0), line(10, 0.6, 10, 9)], 0.01);
    expect(r.filter((p) => p.kind === 'gap').map((p) => p.size!.toFixed(3))).toEqual(['0.200']);
    expect(r.filter((p) => p.kind === 'end')).toHaveLength(4);
  });

  it('a branch is reported once and its ends are not loose', () => {
    const square = [line(0, 0, 10, 0), line(10, 0, 10, 10), line(10, 10, 0, 10), line(0, 10, 0, 0)];
    expect(brief([...square, line(10, 0, 30, 0)])).toEqual([['end', 30, 0], ['branch', 10, 0]]);
  });
});

describe('checkContours: crossings and overlaps', () => {
  it('a figure eight of one polyline, of lines, open', () => {
    const eight: [number, number][] = [[0, 0], [10, 10], [10, 0], [0, 10]];
    expect(brief([poly(true, ...eight)])).toEqual([['crossing', 5, 5]]);
    expect(brief(eight.map(([x, y], i) => line(x, y, ...eight[(i + 1) % 4]!)))).toEqual([['crossing', 5, 5]]);
    expect(brief([poly(false, ...eight)]).filter((p) => p[0] === 'crossing')).toEqual([['crossing', 5, 5]]);
  });

  it('a polyline touching itself at a vertex is one place', () => {
    expect(brief([poly(true, [0, 0], [10, 0], [10, 10], [5, 5], [0, 10], [5, 5])]).filter((p) => p[0] === 'crossing').length).toBeLessThanOrEqual(1);
    expect(brief([poly(true, [0, 0], [5, 5], [10, 0], [10, 10], [5, 5], [0, 10])])).toEqual([['crossing', 5, 5]]);
  });

  it('smooth joints of rounded shapes are clean, also rotated, large and joined over gaps', () => {
    const plate = filletPolylineVertices(poly(true, [0, 0], [200, 0], [200, 100], [0, 100]), 10).shape;
    const slot = [line(5, 0, 35, 0), arcShape(vec(35, 5), 5, -Math.PI / 2, Math.PI / 2), line(35, 10, 5, 10), arcShape(vec(5, 5), 5, Math.PI / 2, -Math.PI / 2)];
    const big = filletPolylineVertices(poly(true, [0, 0], [9000, 0], [9000, 5000], [0, 5000]), 2000).shape;
    for (let k = 0; k < 24; k++) {
      const turned = [plate, ...slot.map((s) => rotateShape(s, vec(0, 0), 0)), big].map((s) => rotateShape(s, vec(3, 7), k * 0.2618));
      expect(problems([turned[0]!]), `plate ${k}`).toEqual([]);
      expect(problems(turned.slice(1, 5), 0.01), `slot ${k}`).toEqual([]);
      expect(problems([turned[5]!]), `big ${k}`).toEqual([]);
    }
    const loose = [line(5, 0.004, 35, 0.004), ...slot.slice(1)];
    expect(problems(loose, 0.01)).toEqual([]);
    // A circle of two arcs.
    expect(problems([arcShape(vec(0, 0), 5, 0, 2), arcShape(vec(0, 0), 5, 2, 0)])).toEqual([]);
  });

  it('contours crossing or touching each other; a hole inside is fine; center lines are ignored', () => {
    const square = poly(true, [0, 0], [20, 0], [20, 20], [0, 20]);
    expect(problems([square, circleShape(vec(10, 10), 5)])).toEqual([]);
    expect(brief([square, circleShape(vec(20, 10), 5)]).sort()).toEqual([['crossing', 20, 15], ['crossing', 20, 5]]);
    expect(brief([square, circleShape(vec(15, 10), 5)])).toEqual([['crossing', 20, 10]]);
    expect(brief([square, line(-5, 10, 25, 10)])).toEqual([['end', -5, 10], ['end', 25, 10]]);
  });

  it('a duplicate is reported once and does not break the contour; partial overlap', () => {
    const t = triangle(0);
    const r = checkContours([...t, line(10, 0, 0, 0)]);
    expect(r.problems).toEqual([{ kind: 'overlap', point: { x: 5, y: 0 } }]);
    expect([r.contours.length, r.open]).toEqual([1, 0]);
    expect(brief([circleShape(vec(0, 0), 5), circleShape(vec(0, 0), 5)]).map((p) => p[0])).toEqual(['overlap']);
    expect(brief([...t, line(2, 0, 6, 0)]).filter((p) => p[0] === 'overlap')).toEqual([['overlap', 4, 0]]);
  });

  it('nothing, points only', () => {
    expect(checkContours([])).toEqual({ problems: [], contours: [], open: 0 });
    expect(checkContours([polylineShape([], false)])).toEqual({ problems: [], contours: [], open: 0 });
  });

  it('a large drawing is checked in reasonable time', () => {
    const s: Shape[] = [];
    for (let i = 0; i < 60; i++) for (let j = 0; j < 40; j++) {
      const [x, y] = [i * 20, j * 20];
      s.push(line(x, y, x + 10, y), line(x + 10, y, x + 10, y + 10), line(x + 10, y + 10, x, y));
    }
    const t0 = performance.now();
    const r = checkContours(s, 0.01);
    expect([r.problems.length, r.contours.length]).toEqual([0, 2400]);
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});
