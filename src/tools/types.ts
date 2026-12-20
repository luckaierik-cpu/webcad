import type { Shape } from '../geometry/shapes';
import type { Vec2 } from '../geometry/vec';
import type { DocCommand } from '../commands/command';
import type { ReadonlyDocument } from '../model/document';
import type { EntityId, LayerId } from '../model/entities';

export interface PromptOption {
  /** Stable key returned to the tool. */
  readonly key: string;
  /** Slovak label; its capital letter is the shortcut. */
  readonly label: string;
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

export interface PointRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Base for rubber-banding, relative input, ortho, perpendicular snap and direct distance entry. */
  readonly base?: Vec2;
  /** Temporary geometry shown while the cursor moves. */
  readonly preview?: (cursor: Vec2) => readonly Shape[];
}

export interface DistanceRequest {
  readonly prompt: string;
  readonly options?: readonly PromptOption[];
  /** Picking a point yields its distance from base. */
  readonly base: Vec2;
  readonly preview?: (cursor: Vec2) => readonly Shape[];
}

export interface ViewControl {
  zoomExtents(): void;
  zoomWindow(a: Vec2, b: Vec2): void;
}

/** Everything an interactive tool may use. Tools never touch DOM or mutate the document directly. */
export interface ToolContext {
  readonly doc: ReadonlyDocument;
  readonly layerId: LayerId;
  readonly view: ViewControl;
  getPoint(req: PointRequest): Promise<PointResult>;
  getDistance(req: DistanceRequest): Promise<DistanceResult>;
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
  run(ctx: ToolContext): Promise<void>;
}
