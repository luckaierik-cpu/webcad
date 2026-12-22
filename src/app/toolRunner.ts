import { angleOf, degToRad } from '../geometry/angle';
import { distance, normalize, add, scale, sub, type Vec2 } from '../geometry/vec';
import { EPS_POINT } from '../geometry/tolerance';
import type { Mark } from '../geometry/mark';
import type { AnyShape } from '../geometry/shapes';
import type { DocCommand } from '../commands/command';
import type { UndoStack } from '../commands/undoStack';
import type { ReadonlyDocument } from '../model/document';
import type { Entity, EntityId, LayerId } from '../model/entities';
import { sk } from '../i18n/sk';
import { parseCoordinate, parseNumber, resolveCoordinate } from '../input/parse';
import { cleanText, expandTextCodes, normalizeName } from '../util/text';
import { lookupCommand, type InstantCommand } from '../tools/registry';
import { optionShortcut } from '../tools/options';
import {
  CancelError,
  type AngleRequest,
  type AngleResult,
  type ChoiceRequest,
  type ChoiceResult,
  type DistanceRequest,
  type DistanceResult,
  type EntityRequest,
  type EntityResult,
  type NumberRequest,
  type NumberResult,
  type PointRequest,
  type PointResult,
  type PromptOption,
  type SelectionRequest,
  type SelectionResult,
  type TextRequest,
  type TextResult,
  type ToolContext,
  type ToolDef,
  type ToolVars,
  type ViewControl,
} from '../tools/types';

export interface RunnerHost {
  readonly doc: ReadonlyDocument;
  readonly undoStack: UndoStack;
  readonly view: ViewControl;
  readonly vars: ToolVars;
  message(text: string): void;
  instant(cmd: InstantCommand): void;
  /** Called whenever prompt, options or active tool change. */
  changed(): void;
  /** Returns and clears the selection made before the command (empty if none). */
  takePreselection(): EntityId[];
  /** Selection collected while a selection prompt is pending. */
  currentSelection(): EntityId[];
  clearSelection(): void;
  setHighlight(ids: readonly EntityId[]): void;
  setMarks(marks: readonly Mark[]): void;
  /** Selects objects after a tool has ended. */
  select(ids: readonly EntityId[]): void;
}

type Settle<R> = { resolve: (r: R) => void; reject: (e: unknown) => void };

type Pending =
  | ({ kind: 'point'; req: PointRequest } & Settle<PointResult>)
  | ({ kind: 'distance'; req: DistanceRequest; first: Vec2 | null } & Settle<DistanceResult>)
  | ({ kind: 'angle'; req: AngleRequest } & Settle<AngleResult>)
  | ({ kind: 'selection'; req: SelectionRequest } & Settle<SelectionResult>)
  | ({ kind: 'entity'; req: EntityRequest } & Settle<EntityResult>)
  | ({ kind: 'number'; req: NumberRequest } & Settle<NumberResult>)
  | ({ kind: 'text'; req: TextRequest } & Settle<TextResult>)
  | ({ kind: 'choice'; req: ChoiceRequest } & Settle<ChoiceResult>);

export type PendingKind = Pending['kind'];

/** Typed text as stored: one line, AutoCAD codes (%%c…) replaced; empty when only spaces were typed. */
const textContent = (typed: string): string => (typed.trim() ? cleanText(expandTextCodes(cleanText(typed))) : '');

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
 * Runs interactive tools and routes user input (command line text, picked points, picked entities,
 * Esc) to the pending prompt. Implements ToolContext for the active tool. No DOM dependencies.
 */
export class ToolRunner implements ToolContext {
  private pending: Pending | null = null;
  private active: ToolDef | null = null;
  private lastTool: ToolDef | null = null;
  private runToken = 0;
  private finalSelection: readonly EntityId[] = [];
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
  get vars(): ToolVars {
    return this.host.vars;
  }
  getPoint(req: PointRequest): Promise<PointResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'point', req, resolve, reject }));
  }
  getDistance(req: DistanceRequest): Promise<DistanceResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'distance', req, first: null, resolve, reject }));
  }
  getAngle(req: AngleRequest): Promise<AngleResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'angle', req, resolve, reject }));
  }
  getNumber(req: NumberRequest): Promise<NumberResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'number', req, resolve, reject }));
  }
  getText(req: TextRequest): Promise<TextResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'text', req, resolve, reject }));
  }
  getSelection(req: SelectionRequest): Promise<SelectionResult> {
    const pre = req.resume ? [] : this.host.takePreselection();
    if (pre.length > 0) {
      this.host.message(`${formatPrompt(req.prompt)} ${sk.messages.selectedCount(pre.length)}`);
      return Promise.resolve({ type: 'selection', ids: pre });
    }
    return new Promise((resolve, reject) => this.setPending({ kind: 'selection', req, resolve, reject }));
  }
  getEntity(req: EntityRequest): Promise<EntityResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'entity', req, resolve, reject }));
  }
  getChoice(req: ChoiceRequest): Promise<ChoiceResult> {
    return new Promise((resolve, reject) => this.setPending({ kind: 'choice', req, resolve, reject }));
  }
  highlight(ids: readonly EntityId[]): void {
    this.host.setHighlight(ids);
  }
  mark(marks: readonly Mark[]): void {
    this.host.setMarks(marks);
  }
  select(ids: readonly EntityId[]): void {
    this.finalSelection = ids;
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
  get pendingKind(): PendingKind | null {
    return this.pending?.kind ?? null;
  }
  get promptText(): string {
    const p = this.pending;
    if (!p) return sk.prompts.command;
    if (p.kind === 'distance' && p.first) return formatPrompt(sk.prompts.secondPoint);
    return formatPrompt(p.req.prompt, 'options' in p.req ? p.req.options : undefined);
  }
  get options(): readonly PromptOption[] {
    const p = this.pending;
    return p && 'options' in p.req ? (p.req.options ?? []) : [];
  }
  /** Base point of the pending prompt (for ortho, perpendicular snap, rubber band). */
  get base(): Vec2 | null {
    const p = this.pending;
    if (!p) return null;
    if (p.kind === 'point' || p.kind === 'angle') return p.req.base ?? null;
    if (p.kind === 'distance') return p.req.base ?? p.first;
    return null;
  }
  /** True when a pick on the canvas means a coordinate (snap and ortho apply). */
  get wantsPoint(): boolean {
    const k = this.pending?.kind;
    return k === 'point' || k === 'distance' || k === 'angle';
  }
  /** Entity filter of a pending entity prompt. */
  get entityFilter(): ((e: Entity) => boolean) | null {
    const p = this.pending;
    return p?.kind === 'entity' ? (p.req.filter ?? (() => true)) : null;
  }
  preview(cursor: Vec2): readonly AnyShape[] {
    const p = this.pending;
    if (!p || p.kind === 'text' || !('preview' in p.req)) return [];
    return p.req.preview?.(cursor) ?? [];
  }

  /** The pending text prompt, if any. */
  get textRequest(): TextRequest | null {
    return this.pending?.kind === 'text' ? this.pending.req : null;
  }
  /** Drawing of a text while it is being typed. */
  textPreview(typed: string): readonly AnyShape[] {
    const value = textContent(typed);
    return value ? (this.textRequest?.preview?.(value) ?? []) : [];
  }

  // ---- input ----
  start(tool: ToolDef): void {
    if (this.active) this.cancel();
    const token = ++this.runToken;
    this.active = tool;
    this.lastTool = tool;
    this.finalSelection = [];
    if (!tool.keepsMarks) this.host.setMarks([]);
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
        this.host.setHighlight([]);
        this.host.changed();
        if (this.finalSelection.length) this.host.select(this.finalSelection);
      });
  }

  /** Text entered in the command line (Enter). */
  submitText(raw: string): void {
    const text = raw.trim();
    const p = this.pending;
    if (!p) {
      if (this.active) return; // between prompts of a running tool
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

    if (p.kind === 'selection') {
      const option = matchOption(text, p.req.options ?? []);
      if (option) return this.settleOption(p, option.key);
      if (text) return this.host.message(sk.messages.selectHint);
      const ids = this.host.currentSelection();
      this.host.clearSelection();
      return this.settle(p, ids.length ? { type: 'selection', ids } : { type: 'enter' });
    }
    if (!text) return this.settleEnter(p);
    // Everything typed is content, also numbers and option letters.
    if (p.kind === 'text') return this.settle(p, { type: 'text', value: textContent(raw) });
    const opt = 'options' in p.req ? matchOption(text, p.req.options ?? []) : undefined;
    if (opt) return this.settleOption(p, opt.key);
    if (p.kind === 'entity' || p.kind === 'choice') return this.host.message(sk.messages.invalidInput);

    const coord = parseCoordinate(text);
    const num = parseNumber(text);
    switch (p.kind) {
      case 'point': {
        if (coord) return this.resolvePoint(p, resolveCoordinate(coord, this.lastPointValue));
        if (num !== null) {
          const base = p.req.base ?? this.lastPointValue;
          const dir = base && this.cursor ? normalize(sub(this.cursor, base)) : null;
          if (!base || !dir) return this.host.message(sk.messages.needDirection);
          return this.resolvePoint(p, add(base, scale(dir, num)));
        }
        break;
      }
      case 'distance': {
        if (num !== null) return this.settle(p, { type: 'number', value: num });
        if (coord) return this.submitPoint(resolveCoordinate(coord, this.lastPointValue));
        break;
      }
      case 'number': {
        if (num !== null) return this.settle(p, { type: 'number', value: num });
        break;
      }
      case 'angle': {
        if (num !== null) return this.settle(p, { type: 'angle', value: degToRad(num) });
        if (coord) return this.submitPoint(resolveCoordinate(coord, this.lastPointValue));
        break;
      }
    }
    this.host.message(sk.messages.invalidInput);
  }

  /** Point picked on the canvas (already snapped / ortho-constrained). */
  submitPoint(pt: Vec2): void {
    const p = this.pending;
    if (!p) return;
    switch (p.kind) {
      case 'point':
        return this.resolvePoint(p, pt);
      case 'distance': {
        const base = p.req.base ?? p.first;
        if (!base) {
          p.first = pt;
          this.lastPointValue = pt;
          this.host.changed();
          return;
        }
        this.lastPointValue = pt;
        return this.settle(p, { type: 'number', value: distance(base, pt) });
      }
      case 'angle': {
        if (distance(p.req.base, pt) < EPS_POINT) return this.host.message(sk.messages.zeroLength);
        this.lastPointValue = pt;
        return this.settle(p, { type: 'angle', value: angleOf(sub(pt, p.req.base)) });
      }
      default:
        return; // selection / entity picks are routed via submitEntity; numbers and choices ignore points
    }
  }

  /** Entity picked for a pending entity prompt. */
  submitEntity(id: EntityId, point: Vec2): void {
    const p = this.pending;
    if (p?.kind !== 'entity') return;
    this.settle(p, { type: 'entity', id, point });
  }

  /** Option chosen by tapping its chip; typed = unconfirmed content of the command line. */
  submitOption(key: string, typed = ''): void {
    const p = this.pending;
    if (!p || !('options' in p.req) || !(p.req.options ?? []).some((o) => o.key === key)) return;
    if (p.kind === 'text') this.settle(p, { type: 'option', key, value: textContent(typed) });
    else this.settleOption(p, key);
  }

  cancel(): void {
    const p = this.pending;
    this.pending = null;
    if (p) p.reject(new CancelError());
    this.host.changed();
  }

  private resolvePoint(p: Extract<Pending, { kind: 'point' }>, pt: Vec2): void {
    this.lastPointValue = pt;
    this.settle(p, { type: 'point', p: pt });
  }

  private settleEnter(p: Pending): void {
    // Every result union except selection's includes { type: 'enter' }; selection handles Enter itself.
    (p.resolve as (r: { type: 'enter' }) => void)({ type: 'enter' });
    this.afterSettle(p);
  }

  private settleOption(p: Pending, key: string): void {
    (p.resolve as (r: { type: 'option'; key: string }) => void)({ type: 'option', key });
    this.afterSettle(p);
  }

  private settle<P extends Pending>(p: P, r: Parameters<P['resolve']>[0]): void {
    (p.resolve as (r: Parameters<P['resolve']>[0]) => void)(r);
    this.afterSettle(p);
  }

  private afterSettle(p: Pending): void {
    if (this.pending === p) this.pending = null;
    this.host.changed();
  }

  private setPending(p: Pending): void {
    this.pending = p;
    this.host.changed();
  }
}
