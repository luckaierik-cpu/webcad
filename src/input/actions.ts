import type { Vec2 } from '../geometry/vec';

/** Physical pointer device that produced an action. */
export type PointerSource = 'mouse' | 'pen' | 'touch';

/** Commands triggered by keyboard shortcuts. */
export type KeyCommand = 'undo' | 'redo' | 'toggleOrtho' | 'toggleSnap' | 'escape' | 'enter' | 'erase';

/**
 * The only input vocabulary the rest of the application understands.
 * Nothing outside src/input reads DOM pointer or keyboard events.
 */
export type InputAction =
  /**
   * Move the CAD cursor (snap preview). finger is set when the cursor is drawn above a finger.
   * dragFrom is the (cursor) position where an ongoing drag started, once it exceeded the tap slop.
   */
  | {
      readonly type: 'aim';
      readonly screen: Vec2;
      readonly source: PointerSource;
      readonly finger: Vec2 | null;
      readonly dragFrom: Vec2 | null;
    }
  /**
   * Confirm a point at the given screen position. from is set when the point ends a drag (start of
   * the drag; used for selection windows). shift: Shift held (desktop: remove from selection).
   */
  | {
      readonly type: 'pick';
      readonly screen: Vec2;
      readonly source: PointerSource;
      readonly from: Vec2 | null;
      readonly shift: boolean;
    }
  /** Hide the CAD cursor. */
  | { readonly type: 'leave' }
  | { readonly type: 'pan'; readonly dx: number; readonly dy: number }
  | { readonly type: 'zoom'; readonly screen: Vec2; readonly factor: number }
  | { readonly type: 'zoomExtents' }
  | { readonly type: 'command'; readonly command: KeyCommand }
  /** Printable character typed while the command line was not focused. */
  | { readonly type: 'typeChar'; readonly char: string };

/** Input mode chosen in settings. 'pen' = active stylus (S Pen) is primary; 'finger' = fallback. */
export type InputMode = 'pen' | 'finger';
