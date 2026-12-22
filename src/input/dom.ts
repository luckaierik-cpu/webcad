import { vec } from '../geometry/vec';
import type { InputAction, InputMode, PointerSource } from './actions';
import { GestureRecognizer, type PointerSample } from './gestures';
import { mapKey, type KeyFocus } from './keys';

export interface InputOptions {
  /** Current input mode (read on every gesture, so settings apply immediately). */
  mode(): InputMode;
  /** Receives every recognized action. */
  onAction(action: InputAction): void;
  /** The command line element (keyboard focus detection; focused after typing elsewhere). */
  commandLine(): HTMLInputElement | null;
  /** A text for the drawing is being typed (Space is then a character). */
  typingText(): boolean;
}

const SAMPLE_KIND: Record<string, PointerSample['kind']> = {
  pointerdown: 'down',
  pointermove: 'move',
  pointerup: 'up',
  pointercancel: 'cancel',
  pointerleave: 'leave',
};

/**
 * DOM adapter: the ONLY place that listens to pointer, wheel and keyboard events.
 * Converts them to samples for the pure GestureRecognizer / mapKey and forwards the actions.
 */
export class DomInput {
  private readonly recognizer: GestureRecognizer;
  private readonly abort = new AbortController();

  constructor(
    private readonly canvas: HTMLElement,
    private readonly opts: InputOptions,
  ) {
    this.recognizer = new GestureRecognizer(() => opts.mode());
    const o = { signal: this.abort.signal };
    for (const type of Object.keys(SAMPLE_KIND)) {
      canvas.addEventListener(type, (e) => this.pointer(e as PointerEvent), { ...o, passive: false });
    }
    canvas.addEventListener('wheel', (e) => this.wheel(e), { ...o, passive: false });
    // Pointer events drive all canvas gestures. Cancelling the touch events too keeps the browser from
    // running its own gesture recognition (scroll/fling), which would swallow the next tap elsewhere.
    for (const type of ['touchstart', 'touchmove']) canvas.addEventListener(type, (e) => e.preventDefault(), { ...o, passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    canvas.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault(), o); // no autoscroll
    window.addEventListener('keydown', (e) => this.key(e), o);
  }

  dispose(): void {
    this.abort.abort();
  }

  private emit(actions: InputAction[]): void {
    for (const a of actions) this.opts.onAction(a);
  }

  private pointer(e: PointerEvent): void {
    const kind = SAMPLE_KIND[e.type];
    if (!kind) return;
    const type: PointerSource = e.pointerType === 'pen' ? 'pen' : e.pointerType === 'touch' ? 'touch' : 'mouse';
    if (kind === 'down') {
      e.preventDefault();
      if (type !== 'mouse' || e.button === 1) this.canvas.setPointerCapture(e.pointerId);
    }
    const r = this.canvas.getBoundingClientRect();
    this.emit(
      this.recognizer.handle({
        kind,
        id: e.pointerId,
        type,
        x: e.clientX - r.left,
        y: e.clientY - r.top,
        button: e.button,
        buttons: e.buttons,
        pressure: e.pressure,
        time: e.timeStamp,
        shift: e.shiftKey,
      }),
    );
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const r = this.canvas.getBoundingClientRect();
    this.emit(this.recognizer.wheel(vec(e.clientX - r.left, e.clientY - r.top), e.deltaY * unit));
  }

  private key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const cmd = this.opts.commandLine();
    const focus: KeyFocus =
      target && target === cmd ? 'commandLine' : target?.closest('input, textarea, select') ? 'otherField' : 'none';
    const action = mapKey(e, focus, !cmd?.value, this.opts.typingText());
    if (!action) return;
    // Space inside the command line confirms (AutoCAD) and is not inserted.
    e.preventDefault();
    this.opts.onAction(action);
    if (action.type === 'typeChar') cmd?.focus({ preventScroll: true });
  }
}
