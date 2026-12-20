import { expect, type Page } from '@playwright/test';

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
