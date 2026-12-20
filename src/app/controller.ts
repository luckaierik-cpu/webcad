import { bboxOfPoints } from '../geometry/bbox';
import type { Vec2 } from '../geometry/vec';
import { UndoStack } from '../commands/undoStack';
import { CadDocument } from '../model/document';
import type { Entity } from '../model/entities';
import { sk } from '../i18n/sk';
import type { InputAction, InputMode, KeyCommand, PointerSource } from '../input/actions';
import { DomInput } from '../input/dom';
import { APERTURE_PX } from '../input/mapping';
import { CanvasRenderer, type CursorState } from '../render/canvasRenderer';
import { fitBBox, panBy, screenToWorld, zoomAt, type Camera, type Viewport } from '../render/camera';
import { applyOrtho } from '../snap/ortho';
import { ALL_SNAP_MODES, findSnap, type SnapKind, type SnapModes, type SnapResult } from '../snap/osnap';
import type { InstantCommand } from '../tools/registry';
import type { PromptOption, ToolDef } from '../tools/types';
import { Store } from './store';
import { ToolRunner } from './toolRunner';

const HISTORY_LIMIT = 100;
const SETTINGS_KEY = 'webcad.settings.v1';

interface Settings {
  readonly inputMode: InputMode;
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    return { inputMode: parsed.inputMode === 'finger' ? 'finger' : 'pen' };
  } catch {
    return { inputMode: 'pen' };
  }
}

export interface UiState {
  readonly prompt: string;
  readonly options: readonly PromptOption[];
  readonly history: readonly string[];
  readonly activeToolId: string | null;
  readonly commandText: string;
  readonly ortho: boolean;
  readonly snapEnabled: boolean;
  readonly snapModes: SnapModes;
  readonly cursorWorld: Vec2 | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly keypadVisible: boolean;
  readonly systemKeyboard: boolean;
  readonly inputMode: InputMode;
  /** Label of the last started tool (for "repeat" in the context menu). */
  readonly lastToolLabel: string | null;
}

/** Wires document, undo stack, tool runner, snapping, camera and renderer together. */
export class AppController {
  readonly doc = new CadDocument();
  readonly undoStack = new UndoStack(this.doc);
  readonly runner: ToolRunner;
  readonly store: Store<UiState>;

  private camera: Camera = { cx: 100, cy: 60, scale: 3 };
  private viewport: Viewport = { width: 1, height: 1 };
  private dpr = 1;
  private renderer: CanvasRenderer | null = null;
  private input: DomInput | null = null;
  private commandLine: () => HTMLInputElement | null = () => null;
  private resizeObserver: ResizeObserver | null = null;
  private frameRequested = false;
  private cursor: CursorState | null = null;
  private cursorSource: PointerSource = 'mouse';
  private snap: SnapResult | null = null;
  private effective: Vec2 | null = null;

  constructor(isTouch: boolean) {
    this.store = new Store<UiState>({
      prompt: sk.prompts.command,
      options: [],
      history: [],
      activeToolId: null,
      commandText: '',
      ortho: false,
      snapEnabled: true,
      snapModes: ALL_SNAP_MODES,
      cursorWorld: null,
      canUndo: false,
      canRedo: false,
      keypadVisible: isTouch,
      systemKeyboard: false,
      inputMode: loadSettings().inputMode,
      lastToolLabel: null,
    });
    this.runner = new ToolRunner({
      doc: this.doc,
      undoStack: this.undoStack,
      view: { zoomExtents: () => this.zoomExtents(), zoomWindow: (a, b) => this.zoomWindow(a, b) },
      message: (t) => this.message(t),
      instant: (c) => this.instant(c),
      changed: () => this.syncRunner(),
    });
    this.doc.subscribe(() => this.requestRender());
    this.undoStack.subscribe(() =>
      this.store.set({ canUndo: this.undoStack.canUndo, canRedo: this.undoStack.canRedo }),
    );
  }

  // ---- lifecycle ----
  attach(canvas: HTMLCanvasElement, commandLine: () => HTMLInputElement | null): void {
    this.renderer = new CanvasRenderer(canvas);
    this.commandLine = commandLine;
    this.input = new DomInput(canvas, {
      mode: () => this.store.get().inputMode,
      onAction: (a) => this.handleInput(a),
      commandLine,
    });
    const measure = () => {
      const r = canvas.getBoundingClientRect();
      this.viewport = { width: Math.max(1, r.width), height: Math.max(1, r.height) };
      this.dpr = window.devicePixelRatio || 1;
      this.renderer?.resize(this.viewport, this.dpr);
      this.requestRender();
    };
    this.resizeObserver = new ResizeObserver(measure);
    this.resizeObserver.observe(canvas);
    measure();
  }

  detach(): void {
    this.input?.dispose();
    this.resizeObserver?.disconnect();
    this.renderer = null;
  }

  /** Single entry point for all pointer and keyboard input (actions from src/input). */
  handleInput(a: InputAction): void {
    switch (a.type) {
      case 'aim':
        this.cursorSource = a.source;
        this.cursor = { screen: a.screen, finger: a.finger, touch: a.source === 'touch' };
        return this.requestRender();
      case 'pick':
        return this.pick(a.screen, a.source);
      case 'leave':
        this.cursor = null;
        return this.requestRender();
      case 'pan':
        return this.setCamera(panBy(this.camera, a.dx, a.dy));
      case 'zoom':
        return this.setCamera(zoomAt(this.camera, this.viewport, a.screen, a.factor));
      case 'zoomExtents':
        return this.zoomExtents();
      case 'command':
        return this.keyCommand(a.command);
      case 'typeChar':
        return this.setCommandText(this.store.get().commandText + a.char);
    }
  }

  private keyCommand(c: KeyCommand): void {
    switch (c) {
      case 'undo':
        return this.undo();
      case 'redo':
        return this.redo();
      case 'toggleOrtho':
        return this.toggleOrtho();
      case 'toggleSnap':
        return this.toggleSnap();
      case 'escape':
        return this.escape();
      case 'enter':
        return this.submitCommandLine();
    }
  }

  // ---- commands from UI ----
  startTool(tool: ToolDef): void {
    this.runner.start(tool);
  }

  /** Repeats the last tool (Enter on an empty command line does the same). */
  repeatLastTool(): void {
    if (!this.runner.activeTool) this.runner.submitText('');
  }

  setInputMode(inputMode: InputMode): void {
    this.store.set({ inputMode });
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ inputMode } satisfies Settings));
    } catch {
      // Storage unavailable (private mode): the setting lasts for this session only.
    }
  }

  focusCommandLine(): void {
    this.commandLine()?.focus({ preventScroll: true });
  }

  submitCommandLine(): void {
    const text = this.store.get().commandText;
    this.store.set({ commandText: '' });
    this.runner.submitText(text);
  }

  setCommandText(text: string): void {
    this.store.set({ commandText: text });
  }

  submitOption(key: string): void {
    this.store.set({ commandText: '' });
    this.runner.submitOption(key);
  }

  escape(): void {
    this.store.set({ commandText: '' });
    if (this.runner.activeTool) this.runner.cancel();
  }

  instant(cmd: InstantCommand): void {
    switch (cmd) {
      case 'undo':
        return this.undo();
      case 'redo':
        return this.redo();
      case 'ortho':
        return this.toggleOrtho();
      case 'osnap':
        return this.toggleSnap();
    }
  }

  undo(): void {
    if (this.runner.activeTool) this.runner.cancel();
    const c = this.undoStack.undo();
    this.message(c ? sk.messages.undone(c.label) : sk.messages.nothingToUndo);
  }

  redo(): void {
    if (this.runner.activeTool) this.runner.cancel();
    const c = this.undoStack.redo();
    this.message(c ? sk.messages.redone(c.label) : sk.messages.nothingToRedo);
  }

  toggleOrtho(): void {
    const ortho = !this.store.get().ortho;
    this.store.set({ ortho });
    this.message(ortho ? sk.messages.orthoOn : sk.messages.orthoOff);
  }

  toggleSnap(): void {
    const snapEnabled = !this.store.get().snapEnabled;
    this.store.set({ snapEnabled });
    this.message(snapEnabled ? sk.messages.osnapOn : sk.messages.osnapOff);
  }

  setSnapMode(kind: SnapKind, on: boolean): void {
    this.store.set({ snapModes: { ...this.store.get().snapModes, [kind]: on } });
  }

  toggleKeypad(): void {
    this.store.set({ keypadVisible: !this.store.get().keypadVisible, systemKeyboard: false });
  }

  setSystemKeyboard(on: boolean): void {
    this.store.set({ systemKeyboard: on });
  }

  zoomExtents(): void {
    const b = this.doc.extents();
    if (this.doc.entityCount() === 0) {
      this.message(sk.messages.emptyDrawing);
      return;
    }
    this.setCamera(fitBBox(this.camera, this.viewport, b));
  }

  zoomWindow(a: Vec2, b: Vec2): void {
    this.setCamera(fitBBox(this.camera, this.viewport, bboxOfPoints([a, b]), 10));
  }

  // ---- debug / test API ----
  debugState() {
    return {
      entities: [...this.doc.entities()] as Entity[],
      camera: this.camera,
      viewport: this.viewport,
      activeTool: this.runner.activeTool?.id ?? null,
      inputMode: this.store.get().inputMode,
      snap: this.snap,
    };
  }

  // ---- internals ----
  private message(text: string): void {
    const h = [...this.store.get().history, text];
    this.store.set({ history: h.length > HISTORY_LIMIT ? h.slice(-HISTORY_LIMIT) : h });
  }

  private syncRunner(): void {
    this.store.set({
      prompt: this.runner.promptText,
      options: this.runner.options,
      activeToolId: this.runner.activeTool?.id ?? null,
      lastToolLabel: this.runner.lastToolLabel,
    });
    this.requestRender();
  }

  private setCamera(c: Camera): void {
    this.camera = c;
    this.requestRender();
  }

  private pick(screen: Vec2, source: PointerSource): void {
    this.cursorSource = source;
    const { point } = this.resolvePoint(screen, source);
    if (source === 'touch') {
      // Hide the touch cursor after the point is confirmed.
      this.cursor = null;
      this.snap = null;
    }
    this.runner.submitPoint(point);
    this.requestRender();
  }

  /** Applies object snap (priority) and ortho to a screen position. */
  private resolvePoint(screen: Vec2, source: PointerSource): { point: Vec2; snap: SnapResult | null } {
    const raw = screenToWorld(this.camera, this.viewport, screen);
    const st = this.store.get();
    const base = this.runner.base;
    const snap =
      st.snapEnabled && this.runner.wantsPoint
        ? findSnap(this.snappableShapes(), raw, APERTURE_PX[source] / this.camera.scale, st.snapModes, base)
        : null;
    if (snap) return { point: snap.point, snap };
    if (st.ortho && base) return { point: applyOrtho(base, raw), snap: null };
    return { point: raw, snap: null };
  }

  private *snappableShapes(): Iterable<Entity> {
    for (const e of this.doc.entities()) {
      const layer = this.doc.layer(e.layerId);
      if (layer?.visible) yield e;
    }
  }

  private updateEffective(): void {
    if (!this.cursor) {
      this.effective = null;
      this.snap = null;
      this.runner.cursor = null;
      return;
    }
    const r = this.resolvePoint(this.cursor.screen, this.cursorSource);
    this.effective = r.point;
    this.snap = r.snap;
    this.runner.cursor = r.point;
  }

  requestRender(): void {
    if (this.frameRequested || !this.renderer) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      // Snap is evaluated once per frame for the latest cursor position: at high pen hover rates this
      // avoids redundant work while the marker is still drawn in the same frame (no added latency).
      this.updateEffective();
      this.store.set({ cursorWorld: this.effective });
      this.renderer?.draw({
        doc: this.doc,
        camera: this.camera,
        viewport: this.viewport,
        preview: this.effective ? this.runner.preview(this.effective) : [],
        cursor: this.cursor,
        snap: this.snap,
        showGrid: true,
      });
    });
  }
}
