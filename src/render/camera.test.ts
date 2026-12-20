import { describe, expect, it } from 'vitest';
import { vec } from '../geometry/vec';
import { fitBBox, panBy, screenToWorld, visibleWorld, worldToScreen, zoomAt, type Camera } from './camera';
import { gridSteps } from './grid';

const vp = { width: 800, height: 600 };
const cam: Camera = { cx: 0, cy: 0, scale: 2 };

describe('camera', () => {
  it('world origin maps to viewport center; Y is flipped', () => {
    expect(worldToScreen(cam, vp, vec(0, 0))).toEqual(vec(400, 300));
    expect(worldToScreen(cam, vp, vec(10, 10))).toEqual(vec(420, 280));
  });
  it('screenToWorld is the inverse, also far from origin', () => {
    const c = { cx: 1e6, cy: -1e6, scale: 0.37 };
    const p = vec(1e6 + 12.345, -1e6 + 6.789);
    const back = screenToWorld(c, vp, worldToScreen(c, vp, p));
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
  });
  it('zoomAt keeps the point under the cursor fixed', () => {
    const s = vec(123, 456);
    const before = screenToWorld(cam, vp, s);
    const z = zoomAt(cam, vp, s, 3.7);
    const after = screenToWorld(z, vp, s);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(z.scale).toBeCloseTo(7.4);
  });
  it('zoom is clamped', () => {
    expect(zoomAt(cam, vp, vec(0, 0), 1e20).scale).toBe(1e5);
  });
  it('panBy moves content with the pointer', () => {
    const p = vec(5, 5);
    const s0 = worldToScreen(cam, vp, p);
    const s1 = worldToScreen(panBy(cam, 30, -20), vp, p);
    expect(s1.x - s0.x).toBeCloseTo(30);
    expect(s1.y - s0.y).toBeCloseTo(-20);
  });
  it('fitBBox shows the whole box', () => {
    const c = fitBBox(cam, vp, { minX: 0, minY: 0, maxX: 100, maxY: 50 }, 40);
    const w = visibleWorld(c, vp);
    expect(w.minX).toBeLessThanOrEqual(0);
    expect(w.maxX).toBeGreaterThanOrEqual(100);
    expect(w.minY).toBeLessThanOrEqual(0);
    expect(w.maxY).toBeGreaterThanOrEqual(50);
  });
});

describe('gridSteps', () => {
  it('follows the 1-2-5 series', () => {
    expect(gridSteps(12)).toEqual({ minor: 1, major: 10 });
    expect(gridSteps(10).minor).toBe(2);
    expect(gridSteps(10).major).toBe(10);
    expect(gridSteps(3).minor).toBe(5);
    expect(gridSteps(1.2).minor).toBe(10);
  });
  it('minor step is always at least minPx on screen', () => {
    for (const s of [1e-4, 0.013, 0.7, 3.3, 77, 4000]) expect(gridSteps(s).minor * s).toBeGreaterThanOrEqual(12 - 1e-9);
  });
});
