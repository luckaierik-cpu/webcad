import { describe, expect, it } from 'vitest';
import { arcShape, circleShape, lineShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { applyOrtho } from './ortho';
import { ALL_SNAP_MODES, DEFAULT_SNAP_MODES, findSnap } from './osnap';

const L1 = lineShape(vec(0, 0), vec(100, 0));
const L2 = lineShape(vec(50, -50), vec(50, 50));

describe('findSnap', () => {
  it('endpoint', () => {
    expect(findSnap([L1], vec(99, 1), 3, ALL_SNAP_MODES)).toEqual({ point: vec(100, 0), kind: 'endpoint' });
  });
  it('midpoint', () => {
    expect(findSnap([L1], vec(51, 1), 3, ALL_SNAP_MODES)).toEqual({ point: vec(50, 0), kind: 'midpoint' });
  });
  it('intersection beats midpoint', () => {
    expect(findSnap([L1, L2], vec(51, 1), 3, ALL_SNAP_MODES)).toEqual({ point: vec(50, 0), kind: 'intersection' });
  });
  it('center by hovering the circle edge', () => {
    const r = findSnap([circleShape(vec(0, 0), 20)], vec(14.5, 14.5), 3, { ...ALL_SNAP_MODES, nearest: false });
    expect(r).toEqual({ point: vec(0, 0), kind: 'center' });
  });
  it('arc endpoints and center', () => {
    const a = arcShape(vec(0, 0), 10, 0, Math.PI / 2);
    const r = findSnap([a], vec(10, 0.5), 2, ALL_SNAP_MODES)!;
    expect(r.kind).toBe('endpoint');
    expect(r.point.x).toBeCloseTo(10);
  });
  it('perpendicular from base', () => {
    const r = findSnap([L1], vec(30, 1), 3, { ...ALL_SNAP_MODES, midpoint: false }, vec(30, 40))!;
    expect(r.kind).toBe('perpendicular');
    expect(r.point.x).toBeCloseTo(30);
    expect(r.point.y).toBeCloseTo(0);
  });
  it('disabled modes are ignored', () => {
    expect(findSnap([L1], vec(99, 1), 3, { ...DEFAULT_SNAP_MODES, endpoint: false })).toBeNull();
  });
  it('quadrant beats center near a quadrant point', () => {
    const c = circleShape(vec(0, 0), 20);
    expect(findSnap([c], vec(20.5, 1), 3, DEFAULT_SNAP_MODES)).toEqual({ point: vec(20, 0), kind: 'quadrant' });
    expect(findSnap([c], vec(20.5, 1), 3, { ...DEFAULT_SNAP_MODES, quadrant: false })?.kind).toBe('center');
  });
  it('small circle (radius below the aperture): the center wins when the cursor is nearer to it', () => {
    const c = circleShape(vec(20, 20), 6);
    expect(findSnap([c], vec(20.5, 20.3), 7, DEFAULT_SNAP_MODES)).toEqual({ point: vec(20, 20), kind: 'center' });
    expect(findSnap([c], vec(25, 20.3), 7, DEFAULT_SNAP_MODES)).toEqual({ point: vec(26, 20), kind: 'quadrant' });
  });
  it('arc quadrant only on its range', () => {
    const a = arcShape(vec(0, 0), 10, 0.2, Math.PI);
    const r = findSnap([a], vec(0.3, 10.3), 1, DEFAULT_SNAP_MODES)!;
    expect(r.kind).toBe('quadrant');
    expect(r.point.x).toBeCloseTo(0);
    expect(r.point.y).toBeCloseTo(10);
    expect(findSnap([a], vec(10.5, 0), 1, DEFAULT_SNAP_MODES)?.kind).not.toBe('quadrant');
  });
  it('tangent from the base point to a circle', () => {
    const c = circleShape(vec(0, 0), 5);
    const r = findSnap([c], vec(2.6, 4.2), 1, DEFAULT_SNAP_MODES, vec(10, 0))!;
    expect(r.kind).toBe('tangent');
    expect(r.point.x).toBeCloseTo(2.5, 9);
    expect(r.point.y).toBeCloseTo(5 * Math.sin(Math.PI / 3), 9);
    // Without a base point there is no tangent.
    expect(findSnap([c], vec(2.6, 4.2), 1, { ...DEFAULT_SNAP_MODES, center: false })).toBeNull();
  });
  it('nearest: point on a line, circle and arc closest to the cursor; off by default', () => {
    const near = { ...DEFAULT_SNAP_MODES, nearest: true };
    expect(findSnap([L1], vec(30, 1), 3, near)).toEqual({ point: vec(30, 0), kind: 'nearest' });
    const rc = findSnap([circleShape(vec(0, 0), 20)], vec(0, -21), 3, { ...near, center: false, quadrant: false })!;
    expect(rc.kind).toBe('nearest');
    expect(rc.point.y).toBeCloseTo(-20, 9);
    const ra = findSnap([arcShape(vec(0, 0), 10, 0, Math.PI)], vec(7.5, 7.5), 2, { ...near, center: false })!;
    expect(ra.kind).toBe('nearest');
    expect(Math.hypot(ra.point.x, ra.point.y)).toBeCloseTo(10, 9);
    expect(findSnap([L1], vec(30, 1), 3, DEFAULT_SNAP_MODES)).toBeNull();
    // Any other snap in the aperture wins over nearest.
    expect(findSnap([L1], vec(49, 1), 3, near)?.kind).toBe('midpoint');
  });
  it('nothing outside aperture', () => {
    expect(findSnap([L1], vec(50, 10), 3, ALL_SNAP_MODES)).toBeNull();
  });
});

describe('applyOrtho', () => {
  it('snaps to dominant axis', () => {
    expect(applyOrtho(vec(0, 0), vec(10, 3))).toEqual(vec(10, 0));
    expect(applyOrtho(vec(0, 0), vec(-2, -9))).toEqual(vec(0, -9));
  });
});
