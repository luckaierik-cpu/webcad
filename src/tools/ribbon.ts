/**
 * Ribbon structure (AutoCAD style): tabs with the buttons of each tab, and the fixed buttons that stay
 * next to the tabs while they fit. Plain ids only: the ui turns them into buttons, the app uses
 * tabOfItem to switch the tab when a command is started (by button, alias or Enter-repeat).
 */
export type RibbonTabId = 'draw' | 'modify' | 'dim' | 'file' | 'cnc';

export interface RibbonTab {
  readonly id: RibbonTabId;
  /** Tool ids (src/tools/registry) or instant command ids. */
  readonly items: readonly string[];
}

export const RIBBON_TABS: readonly RibbonTab[] = [
  { id: 'draw', items: ['line', 'pline', 'rect', 'circle', 'arc', 'text'] },
  { id: 'modify', items: ['erase', 'move', 'copy', 'rotate', 'mirror', 'offset', 'trim', 'extend', 'fillet', 'scale', 'array', 'explode', 'join', 'editText', 'contour', 'holes', 'check'] },
  { id: 'dim', items: ['dimLinear', 'dimAligned', 'dimRadius', 'dimDiameter'] },
  { id: 'file', items: ['newDrawing', 'open', 'save', 'dxfExport', 'dxfImport'] },
  { id: 'cnc', items: ['camSetup', 'stock', 'datum', 'camTools', 'drill', 'camOperations', 'klartextExport'] },
];

/** Buttons beside the tabs, in display order; those that do not fit are dropped from the end (they are always in the ··· menu). */
export const RIBBON_FIXED = ['undo', 'redo', 'layers', 'zoom-extents'] as const;
export type RibbonFixedId = (typeof RIBBON_FIXED)[number];

/** The tab that holds a command, or null for commands without a tab (e.g. undo, zoom). */
export function tabOfItem(id: string): RibbonTabId | null {
  return RIBBON_TABS.find((t) => t.items.includes(id))?.id ?? null;
}
