import { describe, expect, it } from 'vitest';
import { arcShape, circleShape, lineShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { applyOrtho } from './ortho';
import { ALL_SNAP_MODES, findSnap } from './osnap';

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
    const r = findSnap([circleShape(vec(0, 0), 20)], vec(20.5, 0), 3, { ...ALL_SNAP_MODES, endpoint: false });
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
    expect(findSnap([L1], vec(99, 1), 3, { ...ALL_SNAP_MODES, endpoint: false })).toBeNull();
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
