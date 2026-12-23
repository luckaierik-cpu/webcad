import type { AnyShape } from '../geometry/shapes';
import type { Mark } from '../geometry/mark';
import type { Vec2 } from '../geometry/vec';
import type { DocCommand } from '../commands/command';
import type { ReadonlyDocument } from '../model/document';
import type { Entity, EntityId, LayerId } from '../model/entities';

export interface PromptOption {
  /** Stable key returned to the tool. */
  readonly key: string;
  /** Slovak label; its first letter is the shortcut unless shortcut is given. */
  readonly label: string;
  /** Explicit shortcut letter (when the first letter would clash or AutoCAD uses another). */
  readonly shortcut?: string;
  /** Additional accepted inputs (e.g. English AutoCAD letters). */
  readonly aliases?: readonly string[];
}

export type PointResult =
  | { readonly type: 'point'; readonly p: Vec2 }
  | { readonly type: 'option'; readonly key: string }
  | { readonly type: 'enter' };

export type DistanceResult =
  | { readonly type: 'number'; readonly value: number }
  | { readonly type: 'option'; readonly key: string }
  | { readonly type: 'enter' };

export type SelectionResult =
  | { readonly type: 'selection'; readonly ids: readonly EntityId[] }
  /** The objects selected so far stay selected. */
  | { readonly type: 'option'; readonly key: string }
  /** Enter with an empty selection. */
  | { readonly type: 'enter' };

export type EntityResult =
  | { readonly type: 'entity'; readonly id: EntityId; readonly point: Vec2 }
  | { readonly type: 'option'; readonly key: string }
  | { readonly type: 'enter' };

export type AngleResult =
  /** Radians, CCW from +X (typed values are degrees). */
  | { readonly type: 'angle'; readonly value: number }
  | { readonly type: 'option'; readonly key: string }
  | { readonly type: 'enter' };

export type NumberResult =
  | { readonly type: 'number'; readonly value: number }
  | { readonly type: 'enter' };

export type ChoiceResult = { readonly type: 'option'; readonly key: string } | { readonly type: 'enter' };

export type TextResult =
  | { readonly type: 'text'; readonly value: string }
  /** Option chosen while typing; value = what was typed so far. */
  | { readonly type: 'option'; readonly key: string; readonly value: string }
  /** Enter with empty content. */
  | { readonly type: 'enter' };

export interface TextRequest {
  readonly prompt: string;
  /** Content offered for editing. */
  readonly initial?: string;
  /** Reachable only by their buttons: everything typed is content. */
  readonly options?: readonly PromptOption[];
  readonly preview?: (value: string) => readonly AnyShape[];
}

export interface SelectionRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Goes on with the selection in progress (after an option) instead of taking it as finished. */
  readonly resume?: boolean;
}

export interface EntityRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Only entities passing the filter can be picked. */
  readonly filter?: (e: Entity) => boolean;
  /** Temporary geometry for the entity under the cursor (e.g. trim/extend result preview). */
  readonly preview?: (cursor: Vec2) => readonly AnyShape[];
}

export interface AngleRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Picking a point yields the direction angle from base. */
  readonly base: Vec2;
  readonly preview?: (cursor: Vec2) => readonly AnyShape[];
}

export interface NumberRequest {
  readonly prompt: string;
}

export interface ChoiceRequest {
  readonly prompt: string;
  readonly options: readonly PromptOption[];
}

/** Persistent tool settings (AutoCAD system variables). */
export interface ToolVars {
  offsetDist: number | null;
  filletRadius: number;
  /** Height (mm) and angle (radians) of the last text. */
  textHeight: number;
  textAngle: number;
  /** Largest gap SPOJ closes (mm); 0 = the ends must meet. */
  joinTol: number;
  /** Largest gap bridged when following contours (mm). */
  contourTol: number;
}

/** Settings at start (AutoCAD metric template: text height 2.5). */
export const defaultToolVars = (): ToolVars => ({
  offsetDist: null,
  filletRadius: 0,
  textHeight: 2.5,
  textAngle: 0,
  joinTol: 0,
  contourTol: 0.01,
});

export interface PointRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Base for rubber-banding, relative input, ortho, perpendicular snap and direct distance entry. */
  readonly base?: Vec2;
  /** Temporary geometry shown while the cursor moves. */
  readonly preview?: (cursor: Vec2) => readonly AnyShape[];
}

export interface DistanceRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Picking a point yields its distance from base; without base two points are picked. */
  readonly base?: Vec2;
  readonly preview?: (cursor: Vec2) => readonly AnyShape[];
}

export interface ViewControl {
  zoomExtents(): void;
  zoomWindow(a: Vec2, b: Vec2): void;
  /** Opens the list of CNC operations when the tool ends. */
  openOperations(): void;
}

/** Everything an interactive tool may use. Tools never touch DOM or mutate the document directly. */
export interface ToolContext {
  readonly doc: ReadonlyDocument;
  readonly layerId: LayerId;
  readonly view: ViewControl;
  getPoint(req: PointRequest): Promise<PointResult>;
  getDistance(req: DistanceRequest): Promise<DistanceResult>;
  getAngle(req: AngleRequest): Promise<AngleResult>;
  /** Typed number that is not a length, e.g. a count (points are ignored). */
  getNumber(req: NumberRequest): Promise<NumberResult>;
  /** One line of text for the drawing. */
  getText(req: TextRequest): Promise<TextResult>;
  /** Object selection (tap, window, crossing). Uses the pre-selection when there is one. */
  getSelection(req: SelectionRequest): Promise<SelectionResult>;
  /** Picks one editable entity. */
  getEntity(req: EntityRequest): Promise<EntityResult>;
  /** Waits for one of the options or Enter (points are ignored). */
  getChoice(req: ChoiceRequest): Promise<ChoiceResult>;
  /** Highlights entities while the tool works on them (cleared when the tool ends). */
  highlight(ids: readonly EntityId[]): void;
  /**
   * Marks places in the drawing (all visible: the view zooms out when needed). They stay after the tool
   * ends, until Esc, a change of the drawing or the next command.
   */
  mark(marks: readonly Mark[]): void;
  /** Objects that stay selected after the tool ends, for the next command. */
  select(ids: readonly EntityId[]): void;
  readonly vars: ToolVars;
  execute(cmd: DocCommand): void;
  /** Undoes the most recent document command; false if nothing to undo. */
  undoLast(): boolean;
  newId(): EntityId;
  /** Writes a line to the command history. */
  message(text: string): void;
  /** Overrides the "last point" used for relative input. */
  setLastPoint(p: Vec2): void;
}

/** Thrown into a tool when the user presses Esc. */
export class CancelError extends Error {
  constructor() {
    super('cancelled');
    this.name = 'CancelError';
  }
}

export interface ToolDef {
  readonly id: string;
  /** Accepted command names: Slovak full name, English name, short alias. */
  readonly names: readonly string[];
  readonly label: string;
  /** Marks of the previous command stay (view commands). */
  readonly keepsMarks?: boolean;
  run(ctx: ToolContext): Promise<void>;
}
