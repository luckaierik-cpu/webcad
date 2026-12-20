import { isEmptyBBox, type BBox } from '../geometry/bbox';
import { vec, type Vec2 } from '../geometry/vec';

/** View transform: world point (cx, cy) is at the viewport center; scale is CSS px per mm. */
export interface Camera {
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export const MIN_SCALE = 1e-5;
export const MAX_SCALE = 1e5;

export const clampScale = (s: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export function worldToScreen(cam: Camera, vp: Viewport, p: Vec2): Vec2 {
  return vec((p.x - cam.cx) * cam.scale + vp.width / 2, vp.height / 2 - (p.y - cam.cy) * cam.scale);
}

export function screenToWorld(cam: Camera, vp: Viewport, s: Vec2): Vec2 {
  return vec((s.x - vp.width / 2) / cam.scale + cam.cx, (vp.height / 2 - s.y) / cam.scale + cam.cy);
}

/** Zooms by factor keeping the world point under screen point s fixed. */
export function zoomAt(cam: Camera, vp: Viewport, s: Vec2, factor: number): Camera {
  const scale = clampScale(cam.scale * factor);
  const w = screenToWorld(cam, vp, s);
  // Solve for the new center so that w maps to s again.
  return {
    scale,
    cx: w.x - (s.x - vp.width / 2) / scale,
    cy: w.y - (vp.height / 2 - s.y) / scale,
  };
}

/** Pans by a screen-space delta (content follows the pointer). */
export const panBy = (cam: Camera, dx: number, dy: number): Camera => ({
  ...cam,
  cx: cam.cx - dx / cam.scale,
  cy: cam.cy + dy / cam.scale,
});

/** Camera showing the whole bbox with a margin in px. Empty bbox leaves the camera unchanged. */
export function fitBBox(cam: Camera, vp: Viewport, b: BBox, marginPx = 40): Camera {
  if (isEmptyBBox(b)) return cam;
  const w = Math.max(b.maxX - b.minX, 1e-6);
  const h = Math.max(b.maxY - b.minY, 1e-6);
  const availW = Math.max(vp.width - 2 * marginPx, 1);
  const availH = Math.max(vp.height - 2 * marginPx, 1);
  return {
    cx: (b.minX + b.maxX) / 2,
    cy: (b.minY + b.maxY) / 2,
    scale: clampScale(Math.min(availW / w, availH / h)),
  };
}

/** Visible world rectangle. */
export function visibleWorld(cam: Camera, vp: Viewport): BBox {
  const a = screenToWorld(cam, vp, vec(0, vp.height));
  const b = screenToWorld(cam, vp, vec(vp.width, 0));
  return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
}
