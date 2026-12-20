import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcStartPoint } from './arc';
import { extendShape } from './extend';
import { arcShape, circleShape, lineShape, polylineShape, type Shape } from './shapes';
import { expectPoint } from './testutil';
import { vec } from './vec';

function shape(r: ReturnType<typeof extendShape>): Shape {
  if (!r.ok) throw new Error(r.reason);
  return r.shape;
}

describe('extendShape – lines', () => {
  const l = lineShape(vec(0, 0), vec(5, 0));
  const wall8 = lineShape(vec(8, -5), vec(8, 5));
  const wall12 = lineShape(vec(12, -5), vec(12, 5));
  const wallLeft = lineShape(vec(-3, -5), vec(-3, 5));

  it('extends the end nearest the pick to the nearest boundary', () => {
    expect(shape(extendShape(l, [wall12, wall8, wallLeft], vec(4, 0)))).toEqual(lineShape(vec(0, 0), vec(8, 0)));
    expect(shape(extendShape(l, [wall12, wall8, wallLeft], vec(1, 0)))).toEqual(lineShape(vec(-3, 0), vec(5, 0)));
  });
  it('endpoint already on a boundary: that boundary is skipped, the next one is used', () => {
    const l8 = lineShape(vec(0, 0), vec(8, 0));
    expect(shape(extendShape(l8, [wall8, wall12], vec(7, 0)))).toEqual(lineShape(vec(0, 0), vec(12, 0)));
  });
  it('bounded boundary that the ray misses is ignored', () => {
    const short = lineShape(vec(8, 1), vec(8, 5));
    expect(extendShape(l, [short], vec(4, 0))).toEqual({ ok: false, reason: 'noBoundary' });
  });
  it('boundary endpoint touching the ray counts (within tolerance)', () => {
    const touching = lineShape(vec(8, 0), vec(8, 5));
    expect(shape(extendShape(l, [touching], vec(4, 0)))).toEqual(lineShape(vec(0, 0), vec(8, 0)));
  });
  it('tangent circle as boundary: extends to the tangent point', () => {
    const c = circleShape(vec(10, 2), 2);
    const s = shape(extendShape(l, [c], vec(4, 0)));
    if (s.kind !== 'line') throw new Error();
    expectPoint(s.p2, 10, 0);
  });
  it('parallel boundary gives no result', () => {
    expect(extendShape(l, [lineShape(vec(0, 1), vec(10, 1))], vec(4, 0)).ok).toBe(false);
  });
});

describe('extendShape – arcs, polylines, closed shapes', () => {
  it('extends an arc end across angle 0 to a boundary', () => {
    const a = arcShape(vec(0, 0), 5, Math.PI / 2, (3 * Math.PI) / 2); // left half
    const wall = lineShape(vec(4, -10), vec(4, 0)); // meets the circle at (4,-3)
    const s = shape(extendShape(a, [wall], vec(0, -5))); // pick near the end (-90°)
    if (s.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(s), 0, 5);
    expectPoint(arcEndPoint(s), 4, -3);
  });
  it('extends an arc start backwards', () => {
    const a = arcShape(vec(0, 0), 5, Math.PI / 2, Math.PI);
    const wall = lineShape(vec(3, 0), vec(3, 10)); // meets at (3,4)
    const s = shape(extendShape(a, [wall], vec(0.5, 5)));
    if (s.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(s), 3, 4);
  });
  it('extends the last straight segment of an open polyline', () => {
    const pl = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 5, y: 0, bulge: 0 },
        { x: 5, y: 5, bulge: 0 },
      ],
      false,
    );
    const s = shape(extendShape(pl, [lineShape(vec(0, 9), vec(10, 9))], vec(5, 4)));
    if (s.kind !== 'polyline') throw new Error();
    expect(s.vertices[2]).toEqual({ x: 5, y: 9, bulge: 0 });
  });
  it('extends a final clockwise arc segment of a polyline and updates its bulge', () => {
    // Quarter arc CW from (0,5) to (5,0) around the origin (bulge −tan(π/8)).
    const b = -Math.tan(Math.PI / 8);
    const pl = polylineShape(
      [
        { x: 0, y: 5, bulge: b },
        { x: 5, y: 0, bulge: 0 },
      ],
      false,
    );
    const wall = lineShape(vec(0, -10), vec(0, 0)); // meets the circle at (0,-5)
    const s = shape(extendShape(pl, [wall], vec(5, 0.5)));
    if (s.kind !== 'polyline') throw new Error();
    expectPoint(s.vertices[1], 0, -5);
    expect(s.vertices[0]!.bulge).toBeCloseTo(-Math.tan(Math.PI / 4), 9); // CW semicircle
  });
  it('circles and closed polylines cannot be extended', () => {
    expect(extendShape(circleShape(vec(0, 0), 1), [], vec(1, 0))).toEqual({ ok: false, reason: 'notExtendable' });
    const closed = polylineShape(
      [
        { x: 0, y: 0, bulge: 0 },
        { x: 1, y: 0, bulge: 0 },
        { x: 1, y: 1, bulge: 0 },
      ],
      true,
    );
    expect(extendShape(closed, [], vec(1, 0)).ok).toBe(false);
  });
});
