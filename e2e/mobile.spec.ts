import { expect, test, type Page } from '@playwright/test';
import { open, state, toPage } from './helpers';

test.beforeEach(async ({ page }) => open(page));

async function keypad(page: Page, text: string) {
  for (const ch of text) await page.locator(`[data-key="${ch}"]`).tap();
  await page.locator('[data-key="enter"]').tap();
}

type TouchPoint = { x: number; y: number; id: number };

/** Raw multi-touch via CDP (Playwright has no multi-finger API). One session per gesture. */
async function touchSession(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    send: (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: TouchPoint[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints }),
    close: () => cdp.detach(),
  };
}

test('keypad is shown on touch devices', async ({ page }) => {
  await expect(page.getByTestId('keypad')).toBeVisible();
  await expect(page.locator('[data-key="@"]')).toBeVisible();
  await expect(page.locator('[data-key="<"]')).toBeVisible();
});

test('rectangle @100,50 using toolbar and keypad only', async ({ page }) => {
  await page.locator('[data-tool="rect"]').tap();
  await expect(page.getByTestId('prompt')).toHaveText('Prvý roh:');
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  const e = (await state(page)).entities[0] as unknown as { closed: boolean; vertices: { x: number; y: number }[] };
  expect(e.closed).toBe(true);
  expect(e.vertices[2]).toMatchObject({ x: 100, y: 50 });
});

test('tap places points (circle by two taps)', async ({ page }) => {
  await page.locator('[data-tool="circle"]').tap();
  const c = await toPage(page, { x: 100, y: 60 });
  await page.touchscreen.tap(c.x, c.y);
  await page.touchscreen.tap(c.x + 60, c.y);
  const e = (await state(page)).entities[0] as unknown as { kind: string; r: number };
  expect(e.kind).toBe('circle');
  expect(e.r).toBeGreaterThan(5);
});

test('touch drag picks the point 60 px above the finger', async ({ page }) => {
  await page.locator('[data-tool="line"]').tap();
  await keypad(page, '0,0');
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 - 20 };
  const t = await touchSession(page);
  await t.send('touchStart', [{ x: start.x, y: start.y, id: 1 }]);
  for (let i = 1; i <= 5; i++) await t.send('touchMove', [{ x: start.x, y: start.y + i * 8, id: 1 }]);
  await t.send('touchEnd', []);
  await t.close();
  await expect.poll(async () => (await state(page)).entities.length).toBe(1);
  await page.locator('[data-key="esc"]').tap();
  const s = await state(page);
  const line = s.entities[0] as unknown as { p2: { x: number; y: number } };
  // Finger ended 20 px below the canvas center; the cursor is 60 px above the finger → 40 px above the center.
  expect(line.p2.x).toBeCloseTo(s.camera.cx, 1);
  expect(line.p2.y).toBeCloseTo(s.camera.cy + 40 / s.camera.scale, 1);
});

test('two-finger pinch zooms and pans', async ({ page }) => {
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const before = await state(page);
  const t = await touchSession(page);
  await t.send('touchStart', [
    { x: cx - 40, y: cy, id: 1 },
    { x: cx + 40, y: cy, id: 2 },
  ]);
  for (let i = 1; i <= 6; i++) {
    await t.send('touchMove', [
      { x: cx - 40 - i * 15, y: cy + i * 5, id: 1 },
      { x: cx + 40 + i * 15, y: cy + i * 5, id: 2 },
    ]);
  }
  await t.send('touchEnd', []);
  await t.close();
  const after = await state(page);
  expect(after.camera.scale).toBeGreaterThan(before.camera.scale * 1.5);
  expect(after.entities).toHaveLength(0); // gesture must not create anything
});
