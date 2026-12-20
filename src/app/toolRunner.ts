import { distance, normalize, add, scale, type Vec2 } from '../geometry/vec';
import type { Shape } from '../geometry/shapes';
import type { DocCommand } from '../commands/command';
import type { UndoStack } from '../commands/undoStack';
import type { ReadonlyDocument } from '../model/document';
import type { EntityId, LayerId } from '../model/entities';
import { sk } from '../i18n/sk';
import { parseCoordinate, parseNumber, resolveCoordinate } from '../input/parse';
import { normalizeName } from '../util/text';
import { lookupCommand, type InstantCommand } from '../tools/registry';
import { optionShortcut } from '../tools/options';
import {
  CancelError,
  type DistanceRequest,
  type DistanceResult,
  type PointRequest,
  type PointResult,
  type PromptOption,
  type ToolContext,
  type ToolDef,
  type ViewControl,
} from '../tools/types';

export interface RunnerHost {
  readonly doc: ReadonlyDocument;
  readonly undoStack: UndoStack;
  readonly view: ViewControl;
  message(text: string): void;
  instant(cmd: InstantCommand): void;
  /** Called whenever prompt, options or active tool change. */
  changed(): void;
}

type Pending =
  | { kind: 'point'; req: PointRequest; resolve: (r: PointResult) => void; reject: (e: unknown) => void }
  | { kind: 'distance'; req: DistanceRequest; resolve: (r: DistanceResult) => void; reject: (e: unknown) => void };

/** Formats a prompt AutoCAD-style: "Ďalší bod alebo [Zavrieť/Späť]:". */
export function formatPrompt(text: string, options: readonly PromptOption[] = []): string {
  const bare = text.endsWith(':') ? text.slice(0, -1) : text;
  return options.length ? `${bare} ${sk.prompts.orSuffix} [${options.map((o) => o.label).join('/')}]:` : `${bare}:`;
}

export function matchOption(text: string, options: readonly PromptOption[]): PromptOption | undefined {
  const n = normalizeName(text);
  if (!n) return undefined;
  return options.find(
    (o) =>
      normalizeName(o.label) === n ||
      normalizeName(optionShortcut(o)) === n ||
      (o.aliases ?? []).some((a) => normalizeName(a) === n),
  );
}

/**
 * Runs interactive tools and routes user input (command line text, picked points, Esc) to the
 * pending prompt. Implements ToolContext for the active tool. No DOM dependencies.
 */
export class ToolRunner implements ToolContext {
  private pending: Pending | null = null;
  private active: ToolDef | null = null;
  private lastTool: ToolDef | null = null;
  private runToken = 0;
  private lastPointValue: Vec2 | null = null;
  /** Effective cursor position (after snap/ortho), used for direct distance entry. */
  cursor: Vec2 | null = null;

  constructor(private readonly host: RunnerHost) {}

  // ---- ToolContext ----
  get doc(): ReadonlyDocument {
    return this.host.doc;
  }
  get layerId(): LayerId {
    return this.host.doc.currentLayerId;
  }
  get view(): ViewControl {
    return this.host.view;
  }
  getPoint(req: PointRequest): Promise<PointResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'point', req, resolve, reject }));
  }
  getDistance(req: DistanceRequest): Promise<DistanceResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'distance', req, resolve, reject }));
  }
  execute(cmd: DocCommand): void {
    this.host.undoStack.execute(cmd);
  }
  undoLast(): boolean {
    return this.host.undoStack.undo() !== null;
  }
  newId(): EntityId {
    return this.host.doc.allocId();
  }
  message(text: string): void {
    this.host.message(text);
  }
  setLastPoint(p: Vec2): void {
    this.lastPointValue = p;
  }

  // ---- state for UI / renderer ----
  get activeTool(): ToolDef | null {
    return this.active;
  }
  get lastToolLabel(): string | null {
    return this.lastTool?.label ?? null;
  }
  get lastPoint(): Vec2 | null {
    return this.lastPointValue;
  }
  get promptText(): string {
    return this.pending ? formatPrompt(this.pending.req.prompt, this.pending.req.options) : sk.prompts.command;
  }
  get options(): readonly PromptOption[] {
    return this.pending?.req.options ?? [];
  }
  /** Base point of the pending prompt (for ortho, perpendicular snap, rubber band). */
  get base(): Vec2 | null {
    return this.pending?.req.base ?? null;
  }
  get wantsPoint(): boolean {
    return this.pending !== null;
  }
  preview(cursor: Vec2): readonly Shape[] {
    return this.pending?.req.preview?.(cursor) ?? [];
  }

  // ---- input ----
  start(tool: ToolDef): void {
    if (this.active) this.cancel();
    const token = ++this.runToken;
    this.active = tool;
    this.lastTool = tool;
    this.host.message(`${sk.prompts.command} ${tool.names[0]}`);
    this.host.changed();
    tool
      .run(this)
      .catch((e: unknown) => {
        if (e instanceof CancelError) this.host.message(sk.messages.cancelled);
        else {
          console.error(e);
          this.host.message(String(e));
        }
      })
      .finally(() => {
        if (token !== this.runToken) return;
        this.active = null;
        this.pending = null;
        this.host.changed();
      });
  }

  /** Text entered in the command line (Enter). */
  submitText(raw: string): void {
    const text = raw.trim();
    const p = this.pending;
    if (!p) {
      if (!text) {
        if (this.lastTool) this.start(this.lastTool);
        return;
      }
      const found = lookupCommand(text);
      if (!found) this.host.message(sk.messages.unknownCommand(text));
      else if (found.kind === 'tool') this.start(found.tool);
      else this.host.instant(found.command);
      return;
    }
    this.host.message(`${this.promptText} ${text}`);
    if (!text) return this.resolve({ type: 'enter' });
    const opt = matchOption(text, p.req.options ?? []);
    if (opt) return this.resolve({ type: 'option', key: opt.key });

    const coord = parseCoordinate(text);
    const num = parseNumber(text);
    if (p.kind === 'point') {
      if (coord) return this.resolvePoint(resolveCoordinate(coord, this.lastPointValue));
      if (num !== null) {
        const base = p.req.base ?? this.lastPointValue;
        const dir = base && this.cursor ? normalize({ x: this.cursor.x - base.x, y: this.cursor.y - base.y }) : null;
        if (!base || !dir) return this.host.message(sk.messages.needDirection);
        return this.resolvePoint(add(base, scale(dir, num)));
      }
    } else {
      if (num !== null) return this.resolve({ type: 'number', value: num });
      if (coord) {
        const q = resolveCoordinate(coord, this.lastPointValue);
        return this.resolve({ type: 'number', value: distance(p.req.base, q) });
      }
    }
    this.host.message(sk.messages.invalidInput);
  }

  /** Point picked on the canvas (already snapped / ortho-constrained). */
  submitPoint(pt: Vec2): void {
    const p = this.pending;
    if (!p) return;
    if (p.kind === 'point') this.resolvePoint(pt);
    else this.resolve({ type: 'number', value: distance(p.req.base, pt) });
  }

  /** Option chosen by tapping its chip. */
  submitOption(key: string): void {
    const p = this.pending;
    if (!p || !(p.req.options ?? []).some((o) => o.key === key)) return;
    this.resolve({ type: 'option', key });
  }

  cancel(): void {
    const p = this.pending;
    this.pending = null;
    if (p) p.reject(new CancelError());
    this.host.changed();
  }

  private resolvePoint(pt: Vec2): void {
    this.lastPointValue = pt;
    this.resolve({ type: 'point', p: pt });
  }

  private resolve(r: PointResult | DistanceResult): void {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    // The result union is checked per pending kind by the callers above.
    (p.resolve as (r: PointResult | DistanceResult) => void)(r);
    this.host.changed();
  }

  private setPending(p: Pending): void {
    this.pending = p;
    this.host.changed();
  }
}
