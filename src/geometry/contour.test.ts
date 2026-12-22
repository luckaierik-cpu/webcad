import { describe, expect, it } from 'vitest';
import { analyzeContours, contourArea, contourContains, contourDirection, findContours, locateInContour, roleAtDepth, type ContourShape } from './contour';
import { circleShape, arcShape, lineShape, polylineShape, type PolylineShape } from './shapes';
import { vec, type Vec2 } from './vec';

type V = readonly [number, number, number?];
const poly = (...vs: V[]): PolylineShape => polylineShape(vs.map(([x, y, bulge = 0]) => ({ x, y, bulge })), true);
const rect = (x: number, y: number, w: number, h: number) => poly([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
const Q = Math.tan(Math.PI / 8); // 90° arc
/** Rectangle 100 × 50 with R10 corners, counter-clockwise. */
const rounded = poly([10, 0], [90, 0, Q], [100, 10], [100, 40, Q], [90, 50], [10, 50, Q], [0, 40], [0, 10, Q]);
/** Slot 40 × 10 (centers 30 apart), semicircular ends. */
const slot = poly([5, 0], [35, 0, 1], [35, 10], [5, 10, 1]);

describe('contourArea and contourDirection', () => {
  it('rectangle: positive counter-clockwise, negative clockwise', () => {
    expect(contourArea(rect(0, 0, 4, 3))).toBe(12);
    const cw = poly([0, 0], [0, 3], [4, 3], [4, 0]);
    expect(contourArea(cw)).toBe(-12);
    expect([contourDirection(rect(0, 0, 4, 3)), contourDirection(cw)]).toEqual(['ccw', 'cw']);
  });

  it('arcs outwards, inwards and over 180°', () => {
    expect(contourArea(rounded)).toBeCloseTo(5000 - (4 - Math.PI) * 100, 9);
    expect(contourArea(slot)).toBeCloseTo(300 + Math.PI * 25, 9);
    // Square with a semicircular bite out of the bottom edge.
    expect(contourArea(poly([0, 0, -1], [10, 0], [10, 10], [0, 10]))).toBeCloseTo(100 - (Math.PI * 25) / 2, 9);
    // Circle of two arcs 270° + 90°.
    expect(contourArea(poly([1, 0, Math.tan((3 * Math.PI) / 8)], [0, -1, Q]))).toBeCloseTo(Math.PI, 9);
    expect(contourArea(poly([1, 0, -1], [-1, 0, -1]))).toBeCloseTo(-Math.PI, 9);
  });

  it('is continuous for nearly straight arcs', () => {
    for (const b of [1e-3, 1.01e-4, 0.99e-4, 1e-7, 1e-12, 0]) {
      expect(contourArea(poly([0, 0, b], [100, 0], [100, 100], [0, 100]))).toBeCloseTo(10000 + (10000 * b) / 3, 3);
    }
  });

  it('circle, far from the origin, no area', () => {
    expect(contourArea(circleShape(vec(5, 5), 2))).toBeCloseTo(4 * Math.PI, 12);
    expect(contourArea(rect(1e6, 1e6, 4, 3))).toBeCloseTo(12, 6);
    expect(contourDirection(poly([0, 0], [10, 0], [5, 0]))).toBeNull();
    expect(contourArea(polylineShape([], true))).toBe(0);
  });
});

describe('locateInContour', () => {
  const at = (s: ContourShape, x: number, y: number, tol?: number) => locateInContour(vec(x, y), s, tol);

  it('circle: inside, on, outside', () => {
    const c = circleShape(vec(0, 0), 5);
    expect([at(c, 0, 0), at(c, 3, 4), at(c, 5.1, 0)]).toEqual(['inside', 'on', 'outside']);
    expect(at(c, 5.1, 0, 0.2)).toBe('on');
  });

  it('rays through vertices and along edges', () => {
    const diamond = poly([0, -10], [10, 0], [0, 10], [-10, 0]);
    expect([at(diamond, 0, 0), at(diamond, -20, 0), at(diamond, 20, 0), at(diamond, -5, 10)]).toEqual(['inside', 'outside', 'outside', 'outside']);
    const step = poly([0, 0], [20, 0], [20, 10], [10, 10], [10, 5], [0, 5]);
    expect([at(step, -5, 5), at(step, 15, 5), at(step, 5, 10), at(step, -5, 0)]).toEqual(['outside', 'inside', 'outside', 'outside']);
  });

  it('points on the chord of an arc belong to the side the arc makes', () => {
    // Every chord direction, arcs outwards and inwards, both directions of travel.
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const turn = (x: number, y: number): [number, number] => {
        const clean = (v: number) => Math.round(v * 1e12) / 1e12;
        return [clean(x * Math.cos(a) - y * Math.sin(a)), clean(x * Math.sin(a) + y * Math.cos(a))];
      };
      const p = turn(5, 0);
      const out = poly([...turn(0, 0), 1], turn(10, 0), turn(10, 10), turn(0, 10));
      const bite = poly([...turn(0, 0), -1], turn(10, 0), turn(10, 10), turn(0, 10));
      const outCw = poly(turn(0, 0), turn(0, 10), turn(10, 10), [...turn(10, 0), -1]);
      const biteCw = poly(turn(0, 0), turn(0, 10), turn(10, 10), [...turn(10, 0), 1]);
      expect([out, bite, outCw, biteCw].map((s) => at(s, ...p)), `${k * 45}°`).toEqual(['inside', 'outside', 'inside', 'outside']);
    }
  });

  it('agrees with dense polygons around shapes with arcs, also over 180°', () => {
    const keyhole = poly([-2, -20], [2, -20], [2, 0, Math.tan((1.6 * Math.PI) / 4)], [-2, 0]);
    for (const s of [rounded, slot, keyhole]) {
      const pts: Vec2[] = [];
      s.vertices.forEach((v, i) => {
        const w = s.vertices[(i + 1) % s.vertices.length]!;
        const n = v.bulge ? 400 : 1;
        for (let j = 0; j < n; j++) {
          // Point of the arc at the fraction f of its sweep.
          const f = j / n;
          const th = 4 * Math.atan(v.bulge);
          const [dx, dy] = [w.x - v.x, w.y - v.y];
          if (!th) { pts.push(vec(v.x + dx * f, v.y + dy * f)); continue; }
          const k = Math.sin((th * f) / 2) / Math.sin(th / 2);
          const al = (-th * (1 - f)) / 2;
          pts.push(vec(v.x + k * (dx * Math.cos(al) - dy * Math.sin(al)), v.y + k * (dx * Math.sin(al) + dy * Math.cos(al))));
        }
      });
      const dense = poly(...pts.map((p): V => [p.x, p.y]));
      for (let x = -13; x < 110; x += 3.7) for (let y = -23; y < 60; y += 2.9) expect(at(s, x, y), `${x},${y}`).toBe(at(dense, x, y));
    }
  });
});

describe('findContours', () => {
  it('chains lines and arcs, keeps circles and closed polylines, returns the rest', () => {
    const shapes = [
      circleShape(vec(50, 50), 3),
      lineShape(vec(0, 0), vec(10, 0)),
      arcShape(vec(5, 0), 5, 0, Math.PI),
      rounded,
      lineShape(vec(200, 0), vec(210, 0)),
    ];
    const r = findContours(shapes);
    expect(r.contours.map((c) => [c.shape.kind, [...c.source].sort()])).toEqual([['circle', [0]], ['polyline', [1, 2]], ['polyline', [3]]]);
    expect(r.open.map((c) => c.links.map((l) => l.index))).toEqual([[4]]);
    expect(contourArea(r.contours[1]!.shape)).toBeCloseTo((Math.PI * 25) / 2, 9);
  });

  it('a gap closes only within the tolerance; nothing in, nothing out', () => {
    const tri = [lineShape(vec(0, 0), vec(10, 0)), lineShape(vec(10, 0), vec(5, 5)), lineShape(vec(5, 5), vec(0, 0.005))];
    expect(findContours(tri).contours).toHaveLength(0);
    expect(findContours(tri, 0.01).contours).toHaveLength(1);
    expect(findContours([])).toEqual({ contours: [], open: [], branches: [] });
  });
});

describe('nesting', () => {
  const roles = (...s: ContourShape[]) => analyzeContours(s).map((c) => [c.role, c.depth, c.parent]);

  it('outline, pocket, island, pocket in the island – in any order and direction', () => {
    const islandCw = poly([40, 20], [40, 40], [60, 40], [60, 20]);
    expect(roles(circleShape(vec(50, 30), 2), rect(20, 10, 60, 40), rect(0, 0, 100, 60), islandCw)).toEqual([
      ['pocket', 3, 3],
      ['pocket', 1, 2],
      ['outline', 0, null],
      ['island', 2, 1],
    ]);
  });

  it('two parts side by side, a hole in each', () => {
    expect(roles(rect(0, 0, 10, 10), rect(20, 0, 10, 10), circleShape(vec(5, 5), 2), circleShape(vec(25, 5), 2)).map((r) => r[0])).toEqual([
      'outline', 'outline', 'pocket', 'pocket',
    ]);
  });

  it('touching contours: from inside, from outside, at every vertex', () => {
    const big = rect(0, 0, 20, 20);
    expect(contourContains(big, rect(0, 0, 10, 10))).toBe(true);
    expect(contourContains(big, poly([10, 0], [20, 10], [10, 20], [0, 10]))).toBe(true);
    expect(contourContains(big, circleShape(vec(10, 10), 10))).toBe(true);
    expect(contourContains(big, rect(20, 5, 5, 5))).toBe(false);
  });

  it('inside the bounding box but outside the contour', () => {
    const L = poly([0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]);
    expect(contourContains(L, circleShape(vec(20, 20), 3))).toBe(false);
  });

  it('role by depth', () => {
    expect([0, 1, 2, 3, 4].map(roleAtDepth)).toEqual(['outline', 'pocket', 'island', 'pocket', 'island']);
  });

  it('identical contours do not contain each other; none, no result', () => {
    expect(roles(rect(0, 0, 5, 5), rect(0, 0, 5, 5)).map((r) => r[0])).toEqual(['outline', 'outline']);
    expect(analyzeContours([])).toEqual([]);
  });
});
