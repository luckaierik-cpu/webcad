/**
 * THE configuration table of the input module: which recognized gesture triggers which action.
 * Provisional mapping (see PLAN.md, open task "Doladiť mapovanie podľa /pen-test").
 * Change behaviour here, not in the recognizer or the application.
 */
import type { InputMode, KeyCommand, PointerSource } from './actions';

/** Gestures produced by the recognizer (gestures.ts). */
export type Gesture =
  | 'mouse.move'
  | 'mouse.leftDown'
  | 'mouse.middleDrag'
  | 'mouse.middleDoubleClick'
  | 'mouse.wheel'
  | 'mouse.leave'
  | 'pen.hover'
  | 'pen.down'
  | 'pen.move'
  | 'pen.up'
  | 'pen.leave'
  | 'touch.tap'
  | 'touch.drag'
  | 'touch.dragEnd'
  | 'touch.pinch';

/**
 * Action kinds a gesture can be mapped to.
 *  aim / pick           – cursor / point at the pointer position
 *  aimAbove / pickAbove – cursor / point drawn TOUCH_CURSOR_OFFSET px above the finger
 *  pan, zoom, zoomPan   – view navigation; zoomPan = pinch (zoom + pan together)
 */
export type ActionKind =
  | 'aim'
  | 'pick'
  | 'aimAbove'
  | 'pickAbove'
  | 'leave'
  | 'pan'
  | 'zoom'
  | 'zoomPan'
  | 'zoomExtents'
  | 'none';

const MOUSE: Pick<Record<Gesture, ActionKind>, `mouse.${string}` & Gesture> = {
  'mouse.move': 'aim',
  'mouse.leftDown': 'pick',
  'mouse.middleDrag': 'pan',
  'mouse.middleDoubleClick': 'zoomExtents',
  'mouse.wheel': 'zoom',
  'mouse.leave': 'leave',
};

const PEN: Pick<Record<Gesture, ActionKind>, `pen.${string}` & Gesture> = {
  'pen.hover': 'aim', // snap preview while hovering (if the device delivers hover)
  'pen.down': 'aim', // touching shows the snap preview too (works without hover)…
  'pen.move': 'aim', // (a drag beyond TAP_SLOP carries its start: selection window outside point prompts)
  'pen.up': 'pick', // …and lifting the pen confirms the point (or ends the selection window)
  'pen.leave': 'leave',
};

export const POINTER_MAPPING: Readonly<Record<InputMode, Readonly<Record<Gesture, ActionKind>>>> = {
  /** Default: S Pen draws and enters points; one finger pans; two fingers zoom. */
  pen: {
    ...MOUSE,
    ...PEN,
    'touch.tap': 'none',
    'touch.drag': 'pan',
    'touch.dragEnd': 'none',
    'touch.pinch': 'zoomPan',
  },
  /** Fallback for a finger or passive stylus: tap = point, drag = cursor above the finger, lift = point. */
  finger: {
    ...MOUSE,
    ...PEN,
    'touch.tap': 'pick',
    'touch.drag': 'aimAbove',
    'touch.dragEnd': 'pickAbove',
    'touch.pinch': 'zoomPan',
  },
};

/** Vertical offset of the cursor above the finger in 'aimAbove' / 'pickAbove' (CSS px). */
export const TOUCH_CURSOR_OFFSET = 60;
/** Movement below this is still a tap (CSS px). */
export const TAP_SLOP = 10;
/** Max interval between two middle-button presses for a double click (ms). */
export const DOUBLE_CLICK_MS = 350;
/** Wheel zoom sensitivity per pixel of deltaY. */
export const WHEEL_ZOOM_PER_PX = 0.0015;
/** Snap aperture per pointer source (CSS px). */
export const APERTURE_PX: Readonly<Record<PointerSource, number>> = { mouse: 10, pen: 12, touch: 24 };

/** Keyboard shortcuts (key as in KeyboardEvent.key; 'Ctrl+' also matches Cmd on macOS). */
export const KEY_MAPPING: Readonly<Record<string, KeyCommand>> = {
  F8: 'toggleOrtho',
  F3: 'toggleSnap',
  'Ctrl+z': 'undo',
  'Ctrl+y': 'redo',
  'Ctrl+Shift+z': 'redo',
  Escape: 'escape',
  Enter: 'enter',
  ' ': 'enter', // AutoCAD: space confirms like Enter
  Delete: 'erase', // erase the selection
};

/** Keys that keep their native text-editing meaning while the command line contains text. */
export const TEXT_EDIT_KEYS: readonly string[] = ['Delete'];
