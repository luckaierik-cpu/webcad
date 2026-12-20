import { distance, vec, type Vec2 } from '../geometry/vec';
import type { InputAction, InputMode, PointerSource } from './actions';
import {
  DOUBLE_CLICK_MS,
  POINTER_MAPPING,
  TAP_SLOP,
  TOUCH_CURSOR_OFFSET,
  WHEEL_ZOOM_PER_PX,
  type ActionKind,
  type Gesture,
} from './mapping';

/** DOM-independent pointer sample (converted from PointerEvent by the DOM adapter). */
export interface PointerSample {
  readonly kind: 'down' | 'move' | 'up' | 'cancel' | 'leave';
  readonly id: number;
  readonly type: PointerSource;
  /** Position in canvas CSS px. */
  readonly x: number;
  readonly y: number;
  readonly button: number;
  readonly buttons: number;
  readonly pressure: number;
  /** Milliseconds (monotonic). */
  readonly time: number;
  /** Shift key held. */
  readonly shift?: boolean;
}

interface GestureEvent {
  readonly gesture: Gesture;
  readonly at: Vec2;
  readonly dx?: number;
  readonly dy?: number;
  readonly factor?: number;
  /** Start of the drag this event belongs to (only once the drag exceeded TAP_SLOP). */
  readonly from?: Vec2;
  readonly shift?: boolean;
}

interface PenTrack {
  readonly start: Vec2;
  dragging: boolean;
}

interface TouchTrack {
  readonly start: Vec2;
  pos: Vec2;
  dragging: boolean;
}

/**
 * Pure gesture recognizer + mapper: pointer samples in, InputActions out.
 * Rules (provisional, see mapping.ts):
 *  - pen contact = pointerdown with primary button or pressure > 0; pressure value is otherwise ignored
 *  - the pen's side button is ignored (the system may capture it for Air Command)
 *  - palm rejection: touches are ignored while the pen touches the screen
 *  - a second finger turns any one-finger gesture into a pinch; until all fingers lift, nothing else fires
 */
export class GestureRecognizer {
  private readonly touches = new Map<number, TouchTrack>();
  private multiActive = false;
  private pinch: { mid: Vec2; dist: number } | null = null;
  private penContact = new Map<number, PenTrack>();
  private middlePan: Vec2 | null = null;
  private lastMiddleDown = -Infinity;

  constructor(private readonly mode: () => InputMode) {}

  /** Processes one sample and returns the resulting actions (possibly none). */
  handle(s: PointerSample): InputAction[] {
    const events = s.type === 'touch' ? this.touch(s) : s.type === 'pen' ? this.pen(s) : this.mouse(s);
    return events.flatMap((e) => this.map(e, s.type));
  }

  wheel(at: Vec2, deltaYPx: number): InputAction[] {
    return this.map({ gesture: 'mouse.wheel', at, factor: Math.exp(-deltaYPx * WHEEL_ZOOM_PER_PX) }, 'mouse');
  }

  // ---- recognition ----
  private mouse(s: PointerSample): GestureEvent[] {
    const at = vec(s.x, s.y);
    switch (s.kind) {
      case 'down':
        if (s.button === 0) return [{ gesture: 'mouse.move', at }, { gesture: 'mouse.leftDown', at, shift: !!s.shift }];
        if (s.button === 1) {
          if (s.time - this.lastMiddleDown < DOUBLE_CLICK_MS) {
            this.lastMiddleDown = -Infinity;
            return [{ gesture: 'mouse.middleDoubleClick', at }];
          }
          this.lastMiddleDown = s.time;
          this.middlePan = at;
        }
        return [];
      case 'move': {
        const out: GestureEvent[] = [];
        if (this.middlePan) {
          out.push({ gesture: 'mouse.middleDrag', at, dx: s.x - this.middlePan.x, dy: s.y - this.middlePan.y });
          this.middlePan = at;
        }
        out.push({ gesture: 'mouse.move', at });
        return out;
      }
      case 'up':
        if (s.button === 1) this.middlePan = null;
        return [];
      case 'cancel':
        this.middlePan = null;
        return [];
      case 'leave':
        return [{ gesture: 'mouse.leave', at }];
    }
  }

  private pen(s: PointerSample): GestureEvent[] {
    const at = vec(s.x, s.y);
    const track = this.penContact.get(s.id);
    const touching = track !== undefined;
    const from = track?.dragging ? track.start : undefined;
    switch (s.kind) {
      case 'down': {
        const contact = (s.buttons & 1) === 1 || s.button === 0 || s.pressure > 0;
        if (!contact) return []; // side/eraser button without contact: ignored
        this.penContact.set(s.id, { start: at, dragging: false });
        this.cancelTouches(); // a palm or finger gesture in progress yields to the pen
        return [{ gesture: 'pen.down', at }];
      }
      case 'move':
        if (track) {
          if (!track.dragging && distance(track.start, at) > TAP_SLOP) track.dragging = true;
          return [{ gesture: 'pen.move', at, ...(track.dragging ? { from: track.start } : {}) }];
        }
        return s.pressure === 0 && (s.buttons & 1) === 0 ? [{ gesture: 'pen.hover', at }] : [];
      case 'up':
        if (!touching) return [];
        this.penContact.delete(s.id);
        return [{ gesture: 'pen.up', at, ...(from ? { from } : {}) }];
      case 'cancel':
        this.penContact.delete(s.id);
        return [{ gesture: 'pen.leave', at }];
      case 'leave':
        return touching ? [] : [{ gesture: 'pen.leave', at }];
    }
  }

  private touch(s: PointerSample): GestureEvent[] {
    const at = vec(s.x, s.y);
    if (s.kind === 'down') {
      if (this.penContact.size > 0) return []; // palm rejection
      this.touches.set(s.id, { start: at, pos: at, dragging: false });
      if (this.touches.size >= 2) {
        this.multiActive = true;
        this.pinch = this.pinchState();
      }
      return [];
    }
    const t = this.touches.get(s.id);
    if (!t) return [];
    if (s.kind === 'move') {
      const prev = t.pos;
      t.pos = at;
      if (this.touches.size >= 2 && this.pinch) {
        const next = this.pinchState();
        if (!next) return [];
        const e: GestureEvent = {
          gesture: 'touch.pinch',
          at: next.mid,
          dx: next.mid.x - this.pinch.mid.x,
          dy: next.mid.y - this.pinch.mid.y,
          factor: this.pinch.dist > 0 ? next.dist / this.pinch.dist : 1,
        };
        this.pinch = next;
        return [e];
      }
      if (this.multiActive) return [];
      if (!t.dragging) {
        if (distance(t.start, at) <= TAP_SLOP) return [];
        t.dragging = true;
        // The first drag delta covers the slop so panning does not lag behind the finger.
        return [{ gesture: 'touch.drag', at, dx: at.x - t.start.x, dy: at.y - t.start.y, from: t.start }];
      }
      return [{ gesture: 'touch.drag', at, dx: at.x - prev.x, dy: at.y - prev.y, from: t.start }];
    }
    // up / cancel / leave
    const out: GestureEvent[] = [];
    if (s.kind === 'up' && !this.multiActive && this.touches.size === 1) {
      out.push(t.dragging ? { gesture: 'touch.dragEnd', at: t.pos, from: t.start } : { gesture: 'touch.tap', at: t.start });
    }
    this.touches.delete(s.id);
    if (this.touches.size < 2) this.pinch = null;
    if (this.touches.size === 0) this.multiActive = false;
    return out;
  }

  private cancelTouches(): void {
    this.touches.clear();
    this.pinch = null;
    this.multiActive = false;
  }

  private pinchState(): { mid: Vec2; dist: number } | null {
    const [a, b] = [...this.touches.values()];
    if (!a || !b) return null;
    return { mid: vec((a.pos.x + b.pos.x) / 2, (a.pos.y + b.pos.y) / 2), dist: distance(a.pos, b.pos) };
  }

  // ---- mapping ----
  private map(e: GestureEvent, source: PointerSource): InputAction[] {
    const kind: ActionKind = POINTER_MAPPING[this.mode()][e.gesture];
    const up = (p: Vec2) => vec(p.x, p.y - TOUCH_CURSOR_OFFSET);
    const shift = e.shift ?? false;
    switch (kind) {
      case 'none':
        return [];
      case 'aim':
        return [{ type: 'aim', screen: e.at, source, finger: null, dragFrom: e.from ?? null }];
      case 'pick':
        return [{ type: 'pick', screen: e.at, source, from: e.from ?? null, shift }];
      case 'aimAbove':
        return [{ type: 'aim', screen: up(e.at), source, finger: e.at, dragFrom: e.from ? up(e.from) : null }];
      case 'pickAbove':
        return [{ type: 'pick', screen: up(e.at), source, from: e.from ? up(e.from) : null, shift }];
      case 'leave':
        return [{ type: 'leave' }];
      case 'pan':
        return [{ type: 'pan', dx: e.dx ?? 0, dy: e.dy ?? 0 }];
      case 'zoom':
        return [{ type: 'zoom', screen: e.at, factor: e.factor ?? 1 }];
      case 'zoomPan':
        return [
          { type: 'pan', dx: e.dx ?? 0, dy: e.dy ?? 0 },
          { type: 'zoom', screen: e.at, factor: e.factor ?? 1 },
        ];
      case 'zoomExtents':
        return [{ type: 'zoomExtents' }];
    }
  }
}
