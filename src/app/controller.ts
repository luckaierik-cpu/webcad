import { bboxOfPoints } from '../geometry/bbox';
import { rectFromCorners } from '../geometry/rect';
import { isCurve } from '../geometry/shapes';
import type { Vec2 } from '../geometry/vec';
import { LoadDocument } from '../commands/documentCommands';
import { AddLayer, RemoveLayer, SetCurrentLayer, UpdateLayer } from '../commands/layerCommands';
import { UndoStack } from '../commands/undoStack';
import { CadDocument } from '../model/document';
import type { CurveEntity, Entity, EntityId, LayerId } from '../model/entities';
import type { DocumentSnapshot } from '../model/document';
import { DEFAULT_LAYER_ID, defaultLayer, type Layer } from '../model/layer';
import { clearAutosave, readAutosave, writeAutosave, type KeyValueStore } from '../io/autosave';
import { readDxf } from '../io/dxf/reader';
import { writeDxf } from '../io/dxf/writer';
import { parseProject, PROJECT_EXTENSION, serializeProject, type ProjectData, type ProjectError } from '../io/project';
import { entitiesInRect, entityAt, isEditable } from '../model/query';
import { sk } from '../i18n/sk';
import type { InputAction, InputMode, KeyCommand, PointerSource } from '../input/actions';
import { DomInput } from '../input/dom';
import { APERTURE_PX } from '../input/mapping';
import { CanvasRenderer, type CursorState, type SelectionRect } from '../render/canvasRenderer';
import { fitBBox, panBy, screenToWorld, zoomAt, type Camera, type Viewport } from '../render/camera';
import { applyOrtho } from '../snap/ortho';
import { ALL_SNAP_MODES, findSnap, type SnapKind, type SnapModes, type SnapResult } from '../snap/osnap';
import { eraseTool } from '../tools/modify';
import type { InstantCommand } from '../tools/registry';
import type { PromptOption, ToolDef, ToolVars } from '../tools/types';
import { openTextFile, saveTextFile } from './files';
import { Store } from './store';
import { ToolRunner } from './toolRunner';

const HISTORY_LIMIT = 100;
/** Maximum layer name length (kept DXF R12 friendly). */
export const LAYER_NAME_MAX = 31;
const SETTINGS_KEY = 'webcad.settings.v1';
/** Autosave runs this long after the last change (PLAN.md 3.10). */
const AUTOSAVE_DELAY_MS = 1000;

/** localStorage, or null where it is unavailable (some private modes throw on access). */
function browserStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const stripExtension = (name: string) => name.replace(/\.webcad\.json$|\.json$|\.dxf$/i, '');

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
  readonly selectionCount: number;
  /** Picks select objects (idle or at a "Vyberte objekty" prompt). */
  readonly selecting: boolean;
  /** "Odobrať" toggle: picks and windows remove from the selection (touch alternative to Shift). */
  readonly removeMode: boolean;
  readonly layersOpen: boolean;
  readonly layers: readonly Layer[];
  readonly currentLayerId: LayerId;
  /** Unsaved drawing found in the autosave at startup (offer to restore it). */
  readonly restoreOffer: { readonly savedAt: number; readonly count: number } | null;
  /** Name of the project file last saved / opened (without extension), or null. */
  readonly fileName: string | null;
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
  /** Selection set (pre-selection when idle, gathered objects during "Vyberte objekty"). */
  private selection = new Set<EntityId>();
  /** Entities a running tool works on. */
  private highlighted = new Set<EntityId>();
  /** First corner of a click-click selection window (world). */
  private windowStart: Vec2 | null = null;
  /** Start of a pen/finger drag (screen) while selecting. */
  private dragFrom: Vec2 | null = null;
  private hoverId: EntityId | null = null;
  private readonly vars: ToolVars = { offsetDist: null, filletRadius: 0 };
  private readonly storage: KeyValueStore | null = browserStorage();
  /** Drawing changed since it was last saved to or opened from a project file. */
  private dirty = false;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private autosaveFailed = false;
  /** Autosaved drawing waiting for the user's decision; autosave is paused meanwhile. */
  private pendingRestore: { data: ProjectData; name: string | null } | null = null;
  private readonly flushOnHide = () => {
    if (document.visibilityState === 'hidden') this.flushAutosave();
  };
  private readonly flushNow = () => this.flushAutosave();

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
      selectionCount: 0,
      selecting: true,
      removeMode: false,
      layersOpen: false,
      layers: this.doc.layers(),
      currentLayerId: this.doc.currentLayerId,
      restoreOffer: null,
      fileName: null,
    });
    this.checkAutosave();
    this.runner = new ToolRunner({
      doc: this.doc,
      undoStack: this.undoStack,
      view: { zoomExtents: () => this.zoomExtents(), zoomWindow: (a, b) => this.zoomWindow(a, b) },
      vars: this.vars,
      message: (t) => this.message(t),
      instant: (c) => this.instant(c),
      changed: () => this.syncRunner(),
      takePreselection: () => {
        const ids = [...this.selection].filter((id) => this.isSelectable(id));
        this.setSelection([]);
        return ids;
      },
      currentSelection: () => [...this.selection].filter((id) => this.isSelectable(id)),
      clearSelection: () => this.setSelection([]),
      setHighlight: (ids) => {
        this.highlighted = new Set(ids);
        this.requestRender();
      },
    });
    this.doc.subscribe(() => this.onDocChanged());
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
    // Write the pending autosave before the page is hidden or closed (debounce would lose it).
    document.addEventListener('visibilitychange', this.flushOnHide);
    window.addEventListener('pagehide', this.flushNow);
  }

  detach(): void {
    document.removeEventListener('visibilitychange', this.flushOnHide);
    window.removeEventListener('pagehide', this.flushNow);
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
        this.dragFrom = this.isSelecting() ? a.dragFrom : null;
        return this.requestRender();
      case 'pick':
        this.dragFrom = null;
        return this.pick(a.screen, a.source, a.from, a.shift);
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
      case 'erase':
        return this.eraseSelection();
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
    if (this.windowStart || this.dragFrom) {
      this.windowStart = null;
      this.dragFrom = null;
      this.requestRender();
      return;
    }
    if (this.runner.activeTool) this.runner.cancel();
    else if (this.selection.size) this.clearSelection();
  }

  /** Delete key / erase with a pre-selection. */
  eraseSelection(): void {
    if (this.runner.activeTool) return;
    if (!this.selection.size) return this.message(sk.messages.nothingSelected);
    this.runner.start(eraseTool);
  }

  clearSelection(): void {
    this.setSelection([]);
    this.store.set({ removeMode: false });
  }

  setRemoveMode(on: boolean): void {
    this.store.set({ removeMode: on });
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
      case 'layers':
        return this.setLayersOpen(true);
      case 'newDrawing':
        return this.newDrawing();
      case 'open':
        return void this.openProject();
      case 'save':
        return void this.saveProject();
      case 'dxfExport':
        return void this.exportDxf();
      case 'dxfImport':
        return void this.importDxf();
    }
  }

  // ---- files (open / new / import replace the drawing as one undoable step) ----
  newDrawing(): void {
    this.loadSnapshot({ layers: [defaultLayer()], entities: [], currentLayerId: DEFAULT_LAYER_ID }, sk.tools.newDrawing);
    this.setFile(null, false);
    this.message(sk.messages.newDrawing);
  }

  async saveProject(): Promise<void> {
    const base = this.store.get().fileName ?? sk.files.defaultName;
    const name = await this.saveFile({
      name: base + PROJECT_EXTENSION,
      text: serializeProject(this.doc.snapshot(), this.camera),
      mime: 'application/json',
      description: sk.tools.save,
      extension: '.json',
    });
    if (name === null) return;
    this.setFile(stripExtension(name), false);
    this.message(sk.messages.saved(name));
  }

  async openProject(): Promise<void> {
    const file = await this.openFile('.json,application/json', null);
    if (!file) return;
    const r = parseProject(file.text);
    if (!r.ok) return this.message(this.projectErrorText(r.error));
    this.loadSnapshot(r.data.snapshot, sk.tools.open);
    this.setFile(stripExtension(file.name), false);
    if (r.data.view) this.setCamera({ ...r.data.view });
    else this.zoomExtents();
    this.message(sk.messages.opened(file.name));
  }

  async exportDxf(): Promise<void> {
    const name = await this.saveFile({
      name: `${this.store.get().fileName ?? sk.files.defaultName}.dxf`,
      text: writeDxf(this.doc.snapshot()),
      mime: 'application/dxf',
      description: sk.tools.dxfExport,
      extension: '.dxf',
    });
    if (name !== null) this.message(sk.messages.exported(name));
  }

  async importDxf(): Promise<void> {
    // No accept filter: Android greys out extensions it has no MIME type for.
    const file = await this.openFile(null, 'windows-1250');
    if (!file) return;
    const r = readDxf(file.text, { allocId: () => this.doc.allocId(), allocLayerId: () => this.doc.allocLayerId() });
    if (!r.ok) {
      const msg = { binary: sk.messages.dxfBinary, malformed: sk.messages.dxfMalformed, noEntities: sk.messages.dxfNoEntities };
      return this.message(msg[r.error]);
    }
    const d = r.data;
    this.loadSnapshot(d.snapshot, sk.tools.dxfImport);
    // An imported drawing is not saved as a project yet.
    this.setFile(stripExtension(file.name), true);
    this.message(sk.messages.imported(file.name, d.snapshot.entities.length));
    const skipped = Object.entries(d.skipped).map(([type, n]) => `${n}× ${type}`);
    if (skipped.length) this.message(sk.messages.importSkipped(skipped.join(', ')));
    if (d.degenerate) this.message(sk.messages.importDegenerate(d.degenerate));
    if (d.paperSpace) this.message(sk.messages.importPaperSpace(d.paperSpace));
    if (d.foreignUnits !== null) this.message(sk.messages.importUnits(d.foreignUnits));
    this.message(sk.messages.importUndoHint);
    if (d.snapshot.entities.length) this.zoomExtents();
  }

  /** Accepts the autosaved drawing offered at startup. */
  restoreAutosave(): void {
    const p = this.pendingRestore;
    if (!p) return;
    this.pendingRestore = null;
    this.store.set({ restoreOffer: null });
    this.loadSnapshot(p.data.snapshot, sk.files.restore);
    this.setFile(p.name, true);
    if (p.data.view) this.setCamera({ ...p.data.view });
    else this.zoomExtents();
    this.message(sk.messages.restored);
  }

  discardAutosave(): void {
    if (!this.pendingRestore) return;
    this.pendingRestore = null;
    this.store.set({ restoreOffer: null });
    if (this.storage) clearAutosave(this.storage);
    if (this.dirty) this.scheduleAutosave();
  }

  /** Writes the autosave now if a write is pending. */
  flushAutosave(): void {
    if (!this.autosaveTimer) return;
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = null;
    this.writeAutosaveNow();
  }

  private loadSnapshot(s: DocumentSnapshot, label: string): void {
    if (this.runner.activeTool) this.runner.cancel();
    this.setSelection([]);
    this.undoStack.execute(new LoadDocument(s, label));
  }

  /** Sets the file name and dirty flag after a file operation and saves the state right away. */
  private setFile(name: string | null, dirty: boolean): void {
    this.store.set({ fileName: name });
    this.dirty = dirty;
    if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = null;
    this.writeAutosaveNow();
  }

  private async saveFile(req: Parameters<typeof saveTextFile>[0]): Promise<string | null> {
    try {
      return await saveTextFile(req);
    } catch {
      this.message(sk.messages.fileReadError);
      return null;
    }
  }

  private async openFile(accept: string | null, legacy: string | null) {
    try {
      return await openTextFile(accept, legacy);
    } catch {
      this.message(sk.messages.fileReadError);
      return null;
    }
  }

  private projectErrorText(e: ProjectError): string {
    switch (e.code) {
      case 'notJson':
        return sk.messages.projectNotJson;
      case 'notProject':
        return sk.messages.projectNotWebcad;
      case 'newerVersion':
        return sk.messages.projectNewer(e.version);
      case 'invalid':
        return sk.messages.projectInvalid(e.path);
    }
  }

  /** Startup: offer a drawing that was changed after its last save (PLAN.md 3.10). */
  private checkAutosave(): void {
    const rec = this.storage ? readAutosave(this.storage) : null;
    if (!rec) return;
    const parsed = parseProject(rec.project);
    if (!parsed.ok) return;
    // Saved (or empty) drawings are not offered: the file holds them. Start with an empty drawing.
    if (!rec.dirty || parsed.data.snapshot.entities.length === 0) return;
    this.pendingRestore = { data: parsed.data, name: rec.name };
    this.store.set({ restoreOffer: { savedAt: rec.savedAt, count: parsed.data.snapshot.entities.length } });
  }

  private scheduleAutosave(): void {
    if (this.pendingRestore || !this.storage) return;
    if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      this.writeAutosaveNow();
    }, AUTOSAVE_DELAY_MS);
  }

  private writeAutosaveNow(): void {
    if (this.pendingRestore || !this.storage) return;
    const r = writeAutosave(this.storage, {
      savedAt: Date.now(),
      dirty: this.dirty,
      name: this.store.get().fileName,
      project: serializeProject(this.doc.snapshot(), this.camera),
    });
    if (!r.ok && !this.autosaveFailed) {
      this.message(r.reason === 'quota' ? sk.messages.autosaveQuota : sk.messages.autosaveUnavailable);
    }
    this.autosaveFailed = !r.ok;
  }

  // ---- layers (all changes are undoable document commands) ----
  setLayersOpen(open: boolean): void {
    this.store.set({ layersOpen: open });
  }

  /** Validates a layer name; returns an error message or null. */
  validateLayerName(name: string, exceptId: LayerId | null): string | null {
    const n = name.trim();
    if (!n) return sk.messages.layerNameEmpty;
    if (n.length > LAYER_NAME_MAX) return sk.messages.layerNameTooLong;
    const lower = n.toLocaleLowerCase('sk');
    if (this.doc.layers().some((l) => l.id !== exceptId && l.name.toLocaleLowerCase('sk') === lower)) {
      return sk.messages.layerNameExists(n);
    }
    return null;
  }

  addLayer(): LayerId {
    let i = 1;
    while (this.validateLayerName(sk.layers.defaultName(i), null)) i++;
    const layer: Layer = {
      id: this.doc.allocLayerId(),
      name: sk.layers.defaultName(i),
      color: 7,
      visible: true,
      locked: false,
    };
    this.undoStack.execute(new AddLayer(layer, sk.layers.newLayer));
    return layer.id;
  }

  /** Renames a layer; returns an error message (also written to the history) or null. */
  renameLayer(id: LayerId, name: string): string | null {
    const layer = this.doc.layer(id);
    if (!layer) return null;
    if (id === DEFAULT_LAYER_ID) return this.layerError(sk.messages.layerZero);
    const err = this.validateLayerName(name, id);
    if (err) return this.layerError(err);
    if (layer.name !== name.trim()) this.updateLayer(layer, { name: name.trim() });
    return null;
  }

  setLayerColor(id: LayerId, color: number): void {
    const layer = this.doc.layer(id);
    if (layer && layer.color !== color && color >= 1 && color <= 255) this.updateLayer(layer, { color });
  }

  toggleLayerVisible(id: LayerId): void {
    const layer = this.doc.layer(id);
    if (layer) this.updateLayer(layer, { visible: !layer.visible });
  }

  toggleLayerLocked(id: LayerId): void {
    const layer = this.doc.layer(id);
    if (layer) this.updateLayer(layer, { locked: !layer.locked });
  }

  setCurrentLayer(id: LayerId): void {
    if (this.doc.currentLayerId !== id && this.doc.layer(id)) {
      this.undoStack.execute(new SetCurrentLayer(id, sk.layers.isCurrent));
    }
  }

  removeLayer(id: LayerId): string | null {
    const layer = this.doc.layer(id);
    if (!layer) return null;
    if (id === DEFAULT_LAYER_ID) return this.layerError(sk.messages.layerZero);
    if (id === this.doc.currentLayerId) return this.layerError(sk.messages.layerIsCurrent);
    for (const e of this.doc.entities()) if (e.layerId === id) return this.layerError(sk.messages.layerNotEmpty);
    this.undoStack.execute(new RemoveLayer(layer, sk.layers.remove));
    return null;
  }

  private updateLayer(layer: Layer, patch: Partial<Omit<Layer, 'id'>>): void {
    this.undoStack.execute(new UpdateLayer(layer, { ...layer, ...patch }, sk.tools.layers));
  }

  private layerError(msg: string): string {
    this.message(msg);
    return msg;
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
      selection: [...this.selection],
      pendingKind: this.runner.pendingKind,
      layers: this.doc.layers(),
      currentLayerId: this.doc.currentLayerId,
      dirty: this.dirty,
      fileName: this.store.get().fileName,
      restoreOffer: this.store.get().restoreOffer,
      autosavePending: this.autosaveTimer !== null,
    };
  }

  // ---- internals ----
  private message(text: string): void {
    const h = [...this.store.get().history, text];
    this.store.set({ history: h.length > HISTORY_LIMIT ? h.slice(-HISTORY_LIMIT) : h });
  }

  private syncRunner(): void {
    const wasActive = this.store.get().activeToolId !== null;
    const active = this.runner.activeTool;
    // AutoCAD clears the selection when a command ends.
    if (wasActive && !active) {
      this.selection = new Set();
      this.store.set({ removeMode: false });
    }
    if (!this.isSelecting()) this.windowStart = null;
    this.store.set({
      prompt: this.promptText(),
      options: this.runner.options,
      activeToolId: active?.id ?? null,
      lastToolLabel: this.runner.lastToolLabel,
      selectionCount: this.selection.size,
      selecting: this.isSelecting(),
    });
    this.requestRender();
  }

  private promptText(): string {
    if (!this.runner.activeTool && this.selection.size) return sk.prompts.commandWithSelection(this.selection.size);
    return this.runner.promptText;
  }

  private onDocChanged(): void {
    this.dirty = true;
    this.scheduleAutosave();
    // Drop selected entities that were deleted or became unselectable (hidden/locked layer).
    const keep = [...this.selection].filter((id) => this.isSelectable(id));
    if (keep.length !== this.selection.size) this.setSelection(keep);
    this.store.set({ layers: this.doc.layers(), currentLayerId: this.doc.currentLayerId });
    this.requestRender();
  }

  private isSelectable(id: EntityId): boolean {
    const e = this.doc.entity(id);
    return !!e && isEditable(this.doc, e);
  }

  private setSelection(ids: Iterable<EntityId>): void {
    this.selection = new Set(ids);
    this.store.set({ selectionCount: this.selection.size, prompt: this.promptText() });
    this.requestRender();
  }

  /** True when picks select objects: idle, or at a "Vyberte objekty" prompt. */
  private isSelecting(): boolean {
    const k = this.runner.pendingKind;
    return k === 'selection' || (!this.runner.activeTool && k === null);
  }

  private setCamera(c: Camera): void {
    this.camera = c;
    this.requestRender();
  }

  private pick(screen: Vec2, source: PointerSource, from: Vec2 | null, shift: boolean): void {
    this.cursorSource = source;
    if (source === 'touch') {
      // Hide the touch cursor after the point is confirmed.
      this.cursor = null;
      this.snap = null;
    }
    const kind = this.runner.pendingKind;
    if (this.runner.wantsPoint) {
      this.runner.submitPoint(this.resolvePoint(screen, source).point);
    } else if (kind === 'entity') {
      const world = screenToWorld(this.camera, this.viewport, screen);
      const filter = this.runner.entityFilter ?? undefined;
      const hit = entityAt(this.doc, world, this.aperture(source), filter);
      if (hit) this.runner.submitEntity(hit.id, world);
      else this.message(sk.messages.noObjectHere);
    } else if (this.isSelecting()) {
      this.selectPick(screen, source, from, shift || this.store.get().removeMode);
    }
    this.requestRender();
  }

  private aperture(source: PointerSource): number {
    return APERTURE_PX[source] / this.camera.scale;
  }

  /** Tap = add/remove one object; empty spot = window corner; drag = window from its start. */
  private selectPick(screen: Vec2, source: PointerSource, from: Vec2 | null, remove: boolean): void {
    const world = screenToWorld(this.camera, this.viewport, screen);
    if (from) {
      this.windowStart = null;
      return this.applyWindow(screenToWorld(this.camera, this.viewport, from), world, remove);
    }
    if (this.windowStart) {
      const start = this.windowStart;
      this.windowStart = null;
      return this.applyWindow(start, world, remove);
    }
    const hit = entityAt(this.doc, world, this.aperture(source));
    if (hit) return this.changeSelection([hit.id], remove);
    this.windowStart = world;
  }

  /** Left → right = window (fully inside); right → left = crossing (inside or touching). */
  private applyWindow(a: Vec2, b: Vec2, remove: boolean): void {
    const ids = entitiesInRect(this.doc, rectFromCorners(a, b), b.x < a.x);
    this.changeSelection(ids, remove);
  }

  private changeSelection(ids: readonly EntityId[], remove: boolean): void {
    const next = new Set(this.selection);
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    this.setSelection(next);
  }

  private currentSelectionRect(): SelectionRect | null {
    const end = this.cursor?.screen;
    if (!end) return null;
    const a = this.dragFrom
      ? screenToWorld(this.camera, this.viewport, this.dragFrom)
      : this.windowStart;
    if (!a) return null;
    const b = screenToWorld(this.camera, this.viewport, end);
    return { a, b, crossing: b.x < a.x };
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

  /** Curves on visible layers; dimensions are not snap targets (their points are derived). */
  private *snappableShapes(): Iterable<CurveEntity> {
    for (const e of this.doc.entities()) {
      const layer = this.doc.layer(e.layerId);
      if (layer?.visible && isCurve(e)) yield e;
    }
  }

  private updateEffective(): void {
    if (!this.cursor) {
      this.effective = null;
      this.snap = null;
      this.runner.cursor = null;
      this.hoverId = null;
      return;
    }
    const r = this.resolvePoint(this.cursor.screen, this.cursorSource);
    this.effective = r.point;
    this.snap = r.snap;
    this.runner.cursor = r.point;
    const entityPrompt = this.runner.pendingKind === 'entity';
    this.hoverId =
      (entityPrompt || this.isSelecting()) && !this.dragFrom && !this.windowStart
        ? (entityAt(
            this.doc,
            screenToWorld(this.camera, this.viewport, this.cursor.screen),
            this.aperture(this.cursorSource),
            this.runner.entityFilter ?? undefined,
          )?.id ?? null)
        : null;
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
        selected: this.selection,
        highlighted: this.highlighted,
        hover: this.hoverId,
        selectionRect: this.currentSelectionRect(),
      });
    });
  }
}
