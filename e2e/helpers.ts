import { expect, type Locator, type Page } from '@playwright/test';
import type { CamData } from '../src/model/cam';
import { tabOfItem } from '../src/tools/ribbon';

export interface Vec {
  x: number;
  y: number;
}

export interface DebugState {
  entities: Array<{ kind: string; [k: string]: unknown }>;
  camera: { cx: number; cy: number; scale: number };
  viewport: { width: number; height: number };
  activeTool: string | null;
  inputMode: 'pen' | 'finger';
  snap: { kind: string; point: { x: number; y: number } } | null;
  selection: string[];
  pendingKind: string | null;
  layers: Array<{ id: string; name: string; color: number; visible: boolean; locked: boolean }>;
  currentLayerId: string;
  dirty: boolean;
  fileName: string | null;
  restoreOffer: { savedAt: number; count: number } | null;
  autosavePending: boolean;
  cam: CamData;
  camDrawn: { datum: Vec | null; stock: { min: Vec; max: Vec } | null } | null;
  marks: Array<{ kind: string; point: Vec }>;
  texts: Array<{ value: string; x: number; y: number; px: number; width: number }>;
  dimensions: Array<{ value: string; text: { x: number; y: number; px: number; width: number }; arrows: Array<{ x: number; y: number }> }>;
}

/** Command history text (all lines). */
export const history = (page: Page): Promise<string> => page.locator('.history').innerText();

/** Forces the download-link fallback (as on Android Chrome, which has no showSaveFilePicker). */
export async function withoutSavePicker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // The method lives on Window.prototype: shadow it on the instance.
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true });
  });
}

export async function open(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.getByTestId('prompt')).toHaveText('Príkaz:');
  await page.waitForFunction(() => window.__webcad !== undefined);
}

export const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => window.__webcad!.state() as unknown as DebugState);

/** World (mm) → page coordinates (CSS px), using the live camera. */
export async function toPage(page: Page, w: Vec): Promise<Vec> {
  const s = await state(page);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  return {
    x: box.x + (w.x - s.camera.cx) * s.camera.scale + s.viewport.width / 2,
    y: box.y + s.viewport.height / 2 - (w.y - s.camera.cy) * s.camera.scale,
  };
}

/** Types into the command line and presses Enter for each entry (desktop). */
export async function command(page: Page, ...entries: string[]): Promise<void> {
  const input = page.locator('#cmd');
  for (const e of entries) {
    await input.fill(e);
    await input.press('Enter');
  }
}

export async function keypad(page: Page, text: string) {
  for (const ch of text) await page.locator(`[data-key="${ch}"]`).tap();
  await page.locator('[data-key="enter"]').tap();
}

export type TouchPoint = { x: number; y: number; id: number };

/** Raw multi-touch via CDP (Playwright has no multi-finger API). One session per gesture. */
export async function touchSession(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    send: (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: TouchPoint[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints }),
    close: () => cdp.detach(),
  };
}

/** Emulated active stylus via CDP mouse events with pointerType "pen" (hover = move without button). */
export async function pen(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const ev = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number, pressed: boolean) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      pointerType: 'pen',
      button: type === 'mouseMoved' ? 'none' : 'left',
      buttons: pressed ? 1 : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1,
      force: pressed ? 0.5 : 0,
    });
  return {
    hover: (x: number, y: number) => ev('mouseMoved', x, y, false),
    tap: async (x: number, y: number) => {
      await ev('mouseMoved', x, y, false);
      await ev('mousePressed', x, y, true);
      await ev('mouseReleased', x, y, false);
    },
    /** Pen down at a, drag in steps to b, lift (selection window outside point prompts). */
    drag: async (a: Vec, b: Vec, steps = 8) => {
      await ev('mouseMoved', a.x, a.y, false);
      await ev('mousePressed', a.x, a.y, true);
      for (let i = 1; i <= steps; i++) {
        await ev('mouseMoved', a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, true);
      }
      await ev('mouseReleased', b.x, b.y, false);
    },
    close: () => cdp.detach(),
  };
}

const FIXED_MENU: Record<string, string> = { undo: 'undo', redo: 'redo', layers: 'layers', 'zoom-extents': 'zoom-extents' };

/**
 * Taps a ribbon button the way the user does: opens its tab if needed, then the "more" popover if the
 * button did not fit into the row. Fixed buttons (undo, redo, layers, zoom) that do not fit at the
 * current width are taken from the ··· menu.
 */
export async function tapTool(page: Page, id: string): Promise<void> {
  const btn = page.locator(`.ribbon [data-tool="${id}"]`).first();
  if (id in FIXED_MENU) {
    if (await btn.isVisible()) return press(btn);
    await press(page.locator('[data-action="menu"]'));
    return press(page.locator(`[data-menu="${FIXED_MENU[id]}"]`));
  }
  const tab = tabOfItem(id);
  if (!(await btn.isVisible()) && tab) await press(page.locator(`.ribbon [data-tab="${tab}"]`));
  if (!(await btn.isVisible())) await press(page.locator('.ribbon [data-ribbon="more"]'));
  await press(btn);
}

/** Tap on touch devices (the mobile projects), click on the desktop project. */
async function press(l: Locator): Promise<void> {
  const touch = await l.page().evaluate(() => navigator.maxTouchPoints > 0);
  if (touch) await l.tap();
  else await l.click();
}
