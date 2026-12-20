import { distance, vec, type Vec2 } from '../geometry/vec';

export type PointerKind = 'mouse' | 'touch';

export interface PointerHandlers {
  /** Cursor moved. finger is set for touch (cursor is drawn above it). */
  hover(screen: Vec2, kind: PointerKind, finger: Vec2 | null): void;
  /** A point was confirmed (mouse click, touch tap or end of a touch drag). */
  pick(screen: Vec2, kind: PointerKind): void;
  leave(): void;
  pan(dx: number, dy: number): void;
  zoom(screen: Vec2, factor: number): void;
  zoomExtents(): void;
}

/** Vertical offset of the touch cursor above the finger (CSS px). */
export const TOUCH_CURSOR_OFFSET = 60;
/** Movement below this is still a tap (CSS px). */
const TAP_SLOP = 10;
const DOUBLE_CLICK_MS = 350;

interface SingleTouch {
  readonly start: Vec2;
  pos: Vec2;
  dragging: boolean;
}

/**
 * Translates pointer events on the canvas into CAD gestures:
 *  - mouse: move = hover, left button = pick, middle drag = pan, middle double-click = zoom extents, wheel = zoom
 *  - touch: tap = pick at finger; drag = cursor 60 px above the finger, lift = pick there;
 *           two fingers = pinch zoom + pan
 *  - pen behaves like a mouse.
 */
export class PointerInput {
  private readonly touches = new Map<number, Vec2>();
  private single: SingleTouch | null = null;
  /** After a multi-touch gesture, ignore remaining fingers until all are lifted. */
  private multiActive = false;
  private pinch: { mid: Vec2; dist: number } | null = null;
  private panning: Vec2 | null = null;
  private lastMiddleDown = -Infinity;
  private readonly abort = new AbortController();

  constructor(
    private readonly el: HTMLElement,
    private readonly h: PointerHandlers,
  ) {
    const o = { signal: this.abort.signal };
    el.addEventListener('pointerdown', (e) => this.down(e), o);
    el.addEventListener('pointermove', (e) => this.move(e), o);
    el.addEventListener('pointerup', (e) => this.up(e), o);
    el.addEventListener('pointercancel', (e) => this.cancelPointer(e), o);
    el.addEventListener('pointerleave', (e) => e.pointerType !== 'touch' && h.leave(), o);
    el.addEventListener('wheel', (e) => this.wheel(e), { ...o, passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    // Prevent middle-click autoscroll.
    el.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault(), o);
  }

  dispose(): void {
    this.abort.abort();
  }

  private local(e: PointerEvent | WheelEvent): Vec2 {
    const r = this.el.getBoundingClientRect();
    return vec(e.clientX - r.left, e.clientY - r.top);
  }

  private down(e: PointerEvent): void {
    const p = this.local(e);
    if (e.pointerType === 'touch') {
      e.preventDefault();
      this.el.setPointerCapture(e.pointerId);
      this.touches.set(e.pointerId, p);
      if (this.touches.size === 1 && !this.multiActive) {
        this.single = { start: p, pos: p, dragging: false };
      } else if (this.touches.size >= 2) {
        this.single = null;
        this.multiActive = true;
        this.pinch = this.pinchState();
        this.h.leave();
      }
      return;
    }
    // Mouse / pen
    if (e.button === 1) {
      e.preventDefault();
      const now = performance.now();
      if (now - this.lastMiddleDown < DOUBLE_CLICK_MS) {
        this.h.zoomExtents();
        this.lastMiddleDown = -Infinity;
        return;
      }
      this.lastMiddleDown = now;
      this.panning = p;
      this.el.setPointerCapture(e.pointerId);
    } else if (e.button === 0) {
      this.h.hover(p, 'mouse', null);
      this.h.pick(p, 'mouse');
    }
  }

  private move(e: PointerEvent): void {
    const p = this.local(e);
    if (e.pointerType === 'touch') {
      if (!this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, p);
      if (this.touches.size >= 2 && this.pinch) {
        const next = this.pinchState();
        if (next) {
          this.h.pan(next.mid.x - this.pinch.mid.x, next.mid.y - this.pinch.mid.y);
          if (this.pinch.dist > 0) this.h.zoom(next.mid, next.dist / this.pinch.dist);
          this.pinch = next;
        }
        return;
      }
      const s = this.single;
      if (!s) return;
      s.pos = p;
      if (!s.dragging && distance(s.start, p) > TAP_SLOP) s.dragging = true;
      if (s.dragging) this.h.hover(vec(p.x, p.y - TOUCH_CURSOR_OFFSET), 'touch', p);
      return;
    }
    if (this.panning) {
      this.h.pan(p.x - this.panning.x, p.y - this.panning.y);
      this.panning = p;
    }
    this.h.hover(p, 'mouse', null);
  }

  private up(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      const s = this.single;
      if (s && this.touches.size === 1 && !this.multiActive) {
        const target = s.dragging ? vec(s.pos.x, s.pos.y - TOUCH_CURSOR_OFFSET) : s.start;
        this.h.hover(target, 'touch', null);
        this.h.pick(target, 'touch');
      }
      this.endTouch(e.pointerId);
      return;
    }
    if (e.button === 1) this.panning = null;
  }

  private cancelPointer(e: PointerEvent): void {
    if (e.pointerType === 'touch') this.endTouch(e.pointerId);
    else this.panning = null;
  }

  private endTouch(id: number): void {
    this.touches.delete(id);
    if (this.touches.size < 2) this.pinch = null;
    if (this.touches.size === 0) {
      this.single = null;
      this.multiActive = false;
    }
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const factor = Math.exp(-e.deltaY * unit * 0.0015);
    this.h.zoom(this.local(e), factor);
  }

  private pinchState(): { mid: Vec2; dist: number } | null {
    const [a, b] = [...this.touches.values()];
    if (!a || !b) return null;
    return { mid: vec((a.x + b.x) / 2, (a.y + b.y) / 2), dist: distance(a, b) };
  }
}
