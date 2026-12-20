import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcStartPoint } from './arc';
import { arcShape, circleShape, lineShape, polylineShape } from './shapes';
import { mirrorShape, reflectPoint, rotateShape, translateShape } from './transform';
import { expectPoint } from './testutil';
import { vec } from './vec';

describe('translateShape', () => {
  it('moves every kind and keeps arc angles', () => {
    const l = translateShape(lineShape(vec(0, 0), vec(1, 0)), vec(2, 3));
    expect(l).toEqual(lineShape(vec(2, 3), vec(3, 3)));
    const a = translateShape(arcShape(vec(0, 0), 2, 0.1, 1), vec(-1, 1));
    expect(a).toEqual(arcShape(vec(-1, 1), 2, 0.1, 1));
    const p = translateShape(polylineShape([{ x: 0, y: 0, bulge: 0.5 }, { x: 1, y: 0, bulge: 0 }], true), vec(1, 1));
    expect(p).toEqual(polylineShape([{ x: 1, y: 1, bulge: 0.5 }, { x: 2, y: 1, bulge: 0 }], true));
  });
  it('zero vector returns an equal shape and does not mutate the input', () => {
    const c = circleShape(vec(1, 2), 3);
    const frozen = Object.freeze({ ...c, center: Object.freeze({ ...c.center }) });
    expect(translateShape(frozen, vec(0, 0))).toEqual(c);
  });
});

describe('rotateShape', () => {
  it('rotates a line by 90° around the origin', () => {
    const l = rotateShape(lineShape(vec(1, 0), vec(2, 0)), vec(0, 0), Math.PI / 2);
    if (l.kind !== 'line') throw new Error();
    expectPoint(l.p1, 0, 1);
    expectPoint(l.p2, 0, 2);
  });
  it('rotates arc angles across 0/2π and normalizes them', () => {
    const a = rotateShape(arcShape(vec(0, 0), 1, (3 * Math.PI) / 2, 0), vec(0, 0), Math.PI);
    if (a.kind !== 'arc') throw new Error();
    expect(a.start).toBeCloseTo(Math.PI / 2, 12);
    expect(a.end).toBeCloseTo(Math.PI, 12);
  });
  it('full turn returns the same geometry', () => {
    const l = rotateShape(lineShape(vec(1, 2), vec(3, 4)), vec(5, 5), 2 * Math.PI);
    if (l.kind !== 'line') throw new Error();
    expectPoint(l.p1, 1, 2);
    expectPoint(l.p2, 3, 4);
  });
});

describe('mirrorShape', () => {
  it('reflects points across an oblique axis', () => {
    expectPoint(reflectPoint(vec(1, 0), vec(0, 0), vec(1, 1)), 0, 1);
    expectPoint(reflectPoint(vec(2, 2), vec(0, 0), vec(1, 1)), 2, 2); // on the axis
  });
  it('keeps arcs CCW: mirrored endpoints swap roles', () => {
    const arc = arcShape(vec(0, 0), 1, 0, Math.PI / 2); // (1,0) → (0,1)
    const m = mirrorShape(arc, vec(0, 0), vec(0, 1)); // mirror across the Y axis
    if (!m || m.kind !== 'arc') throw new Error();
    expectPoint(arcStartPoint(m), 0, 1);
    expectPoint(arcEndPoint(m), -1, 0);
  });
  it('negates polyline bulges', () => {
    const pl = polylineShape([{ x: 0, y: 0, bulge: 1 }, { x: 2, y: 0, bulge: 0 }], false);
    const m = mirrorShape(pl, vec(0, -1), vec(1, -1));
    if (!m || m.kind !== 'polyline') throw new Error();
    expect(m.vertices[0]).toEqual({ x: 0, y: -2, bulge: -1 });
  });
  it('degenerate axis (coincident points) returns null', () => {
    expect(mirrorShape(circleShape(vec(0, 0), 1), vec(1, 1), vec(1, 1))).toBeNull();
  });
});
