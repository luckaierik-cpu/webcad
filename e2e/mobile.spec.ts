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

/** Emulated active stylus via CDP mouse events with pointerType "pen" (hover = move without button). */
async function pen(page: Page) {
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
    close: () => cdp.detach(),
  };
}

async function setMode(page: Page, mode: 'pen' | 'finger') {
  await page.locator('[data-action="settings"]').tap();
  await page.locator(`[data-mode="${mode}"]`).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Zavrieť' }).tap();
}

test('portrait 412 px: keypad and all toolbar buttons fit without scrolling', async ({ page }) => {
  await expect(page.getByTestId('keypad')).toBeVisible();
  await expect(page.locator('[data-key="@"]')).toBeVisible();
  await expect(page.locator('[data-key="<"]')).toBeVisible();
  const overflow = await page.locator('.toolbar').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // The whole page must fit the 412 px viewport (no horizontal overflow anywhere).
  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(pageOverflow).toBeLessThanOrEqual(0);
  const ids = ['line', 'pline', 'rect', 'circle', 'arc', 'layers', 'zoom-extents', 'undo', 'redo'];
  ids.push('erase', 'move', 'copy', 'rotate', 'mirror', 'offset', 'trim', 'extend', 'fillet');
  const vw = page.viewportSize()!.width;
  for (const id of ids) {
    const box = (await page.locator(`[data-tool="${id}"]`).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw + 0.5);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const settings = (await page.locator('[data-action="settings"]').boundingBox())!;
  expect(settings.x + settings.width).toBeLessThanOrEqual(vw + 0.5);
  const canvas = (await page.getByTestId('canvas').boundingBox())!;
  expect(canvas.height).toBeGreaterThan(300);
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

test('pen: hover previews the endpoint snap, tap enters the snapped point', async ({ page }) => {
  await page.locator('[data-tool="rect"]').tap();
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  await page.locator('[data-tool="line"]').tap();
  const corner = await toPage(page, { x: 100, y: 50 });
  const p = await pen(page);
  await p.hover(corner.x + 3, corner.y + 2);
  await expect.poll(async () => (await state(page)).snap?.kind).toBe('endpoint');
  await p.tap(corner.x + 3, corner.y + 2);
  await p.tap(corner.x + 3, corner.y + 90);
  await p.close();
  await page.locator('[data-key="esc"]').tap();
  const line = (await state(page)).entities.find((e) => e.kind === 'line') as unknown as { p1: { x: number; y: number } };
  expect(line.p1).toEqual({ x: 100, y: 50 });
});

test('pen mode: one finger pans (never draws), finger tap does nothing', async ({ page }) => {
  await page.locator('[data-tool="circle"]').tap();
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.touchscreen.tap(c.x, c.y);
  const before = await state(page);
  const t = await touchSession(page);
  await t.send('touchStart', [{ ...c, id: 1 }]);
  for (let i = 1; i <= 5; i++) await t.send('touchMove', [{ x: c.x + i * 12, y: c.y, id: 1 }]);
  await t.send('touchEnd', []);
  await t.close();
  const after = await state(page);
  expect(after.entities).toHaveLength(0);
  expect(after.activeTool).toBe('circle');
  expect((before.camera.cx - after.camera.cx) * after.camera.scale).toBeCloseTo(60, 0);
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
  expect(after.entities).toHaveLength(0);
});

test('context menu: Enter finishes a polyline, options are listed', async ({ page }) => {
  await page.locator('[data-tool="pline"]').tap();
  await keypad(page, '0,0');
  await keypad(page, '50,0');
  await keypad(page, '50,50');
  await page.locator('[data-action="menu"]').tap();
  await expect(page.locator('[data-menu="option-close"]')).toBeVisible();
  await page.locator('[data-menu="enter"]').tap();
  const e = (await state(page)).entities[0] as unknown as { kind: string; closed: boolean; vertices: unknown[] };
  expect(e).toMatchObject({ kind: 'polyline', closed: false });
  expect(e.vertices).toHaveLength(3);
  await page.locator('[data-action="menu"]').tap();
  await expect(page.locator('[data-menu="repeat"]')).toHaveText('Zopakovať: Lomená čiara');
});

test('finger fallback mode (settings): tap = point, drag = cursor 60 px above the finger; persists', async ({ page }) => {
  await setMode(page, 'finger');
  expect((await state(page)).inputMode).toBe('finger');
  await page.locator('[data-tool="line"]').tap();
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 - 20 };
  await page.touchscreen.tap(start.x - 50, start.y);
  const t = await touchSession(page);
  await t.send('touchStart', [{ ...start, id: 1 }]);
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
  await page.reload();
  await page.waitForFunction(() => window.__webcad !== undefined);
  expect((await state(page)).inputMode).toBe('finger');
});

test('landscape (secondary): Enter, Esc and the menu stay reachable', async ({ page }) => {
  await page.setViewportSize({ width: 863, height: 360 });
  for (const sel of ['[data-key="enter"]', '[data-key="esc"]', '[data-action="menu"]']) {
    await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
  }
});
