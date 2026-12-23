/** Pure layout math of the ribbon: what fits into the current window size (no fixed device widths). */
export const BUTTON_PX = 44;
/** Padding around the ribbon (both sides together). */
export const RIBBON_PAD_PX = 4;
/**
 * Room one tab needs on average (horizontal ribbon). Tabs are as wide as their labels, at least 44 px:
 * "Kresliť" and "Upraviť" take about 48 px at 12 px font size, the others less.
 */
export const TAB_MIN_PX = 48;

/** Height of one button in the "more" popover, and the popover's padding and border (both sides together). */
export const MORE_BUTTON_PX = 52;
export const MORE_PAD_PX = 10;

export interface RibbonPlan {
  /** Fixed buttons (undo, redo, layers, zoom) shown next to the tabs; the rest is in the ··· menu. */
  readonly fixedShown: number;
  /** Tool buttons of the active tab shown in the row; the rest goes behind the "more" button. */
  readonly toolsShown: number;
  readonly toolsHidden: number;
}

/**
 * size = width of the horizontal ribbon or height of the vertical one (px).
 * Horizontal: tabs and fixed buttons share the first row, the tools of the active tab use the second.
 * Vertical: tabs and fixed buttons stack in the first column, the tools of the active tab in the second.
 */
export function planRibbon(size: number, vertical: boolean, tabCount: number, fixedCount: number, toolCount: number): RibbonPlan {
  const avail = Math.max(0, size - RIBBON_PAD_PX);
  const fixedRoom = vertical
    ? Math.floor(avail / BUTTON_PX) - tabCount
    : Math.floor((avail - tabCount * TAB_MIN_PX) / BUTTON_PX);
  const fixedShown = Math.max(0, Math.min(fixedCount, fixedRoom));
  const capacity = Math.max(1, Math.floor(avail / BUTTON_PX));
  if (toolCount <= capacity) return { fixedShown, toolsShown: toolCount, toolsHidden: 0 };
  // One slot is taken by the "more" button.
  const toolsShown = Math.max(0, capacity - 1);
  return { fixedShown, toolsShown, toolsHidden: toolCount - toolsShown };
}

/** Columns of the "more" popover beside the vertical ribbon, so that it is not taller than the ribbon. */
export function moreColumns(size: number, count: number): number {
  const rows = Math.max(1, Math.floor((size - MORE_PAD_PX) / MORE_BUTTON_PX));
  return Math.max(1, Math.ceil(count / rows));
}
