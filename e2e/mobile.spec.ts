import { expect, test, type Page } from '@playwright/test';
import { keypad, open, pen, state, toPage, touchSession, tapTool, type Vec } from './helpers';

test.beforeEach(async ({ page }) => open(page));

async function setMode(page: Page, mode: 'pen' | 'finger') {
  await page.locator('[data-action="settings"]').tap();
  await page.locator(`[data-mode="${mode}"]`).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Zavrieť' }).tap();
}

test('portrait 412 px: keypad and the ribbon fit without scrolling (details: ribbon.spec.ts)', async ({ page }) => {
  await expect(page.getByTestId('keypad')).toBeVisible();
  await expect(page.locator('[data-key="@"]')).toBeVisible();
  await expect(page.locator('[data-key="<"]')).toBeVisible();
  const overflow = await page.locator('.ribbon').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // The whole page must fit the 412 px viewport (no horizontal overflow anywhere).
  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(pageOverflow).toBeLessThanOrEqual(0);
  const vw = page.viewportSize()!.width;
  const settings = (await page.locator('[data-action="settings"]').boundingBox())!;
  expect(settings.x + settings.width).toBeLessThanOrEqual(vw + 0.5);
  const canvas = (await page.getByTestId('canvas').boundingBox())!;
  expect(canvas.height).toBeGreaterThan(300);
});

test('rectangle @100,50 using toolbar and keypad only', async ({ page }) => {
  await tapTool(page, 'rect');
  await expect(page.getByTestId('prompt')).toHaveText('Prvý roh:');
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  const e = (await state(page)).entities[0] as unknown as { closed: boolean; vertices: { x: number; y: number }[] };
  expect(e.closed).toBe(true);
  expect(e.vertices[2]).toMatchObject({ x: 100, y: 50 });
});

test('pen: hover previews the endpoint snap, tap enters the snapped point', async ({ page }) => {
  await tapTool(page, 'rect');
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  await tapTool(page, 'line');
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
  await tapTool(page, 'circle');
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

test('toolbar tap right after a fast one-finger pan is not swallowed by a browser fling', async ({ page }) => {
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const t = await touchSession(page);
  await t.send('touchStart', [{ ...from, id: 1 }]);
  for (let i = 1; i <= 8; i++) await t.send('touchMove', [{ x: from.x, y: from.y + i * 6, id: 1 }]);
  await t.send('touchEnd', []); // lifted at full speed
  await t.close();
  await tapTool(page, 'circle');
  expect((await state(page)).activeTool).toBe('circle');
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
  await tapTool(page, 'pline');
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
  await tapTool(page, 'line');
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

test('landscape (secondary): Enter, Esc, the menu and all tools stay reachable', async ({ page }) => {
  await page.setViewportSize({ width: 863, height: 360 });
  for (const sel of ['[data-key="enter"]', '[data-key="esc"]', '[data-action="menu"]']) {
    await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
  }
  for (const tool of await page.locator('.tool').all()) {
    await expect(tool).toBeInViewport({ ratio: 1 });
    expect((await tool.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  }
  expect((await page.getByTestId('canvas').boundingBox())!.height).toBeGreaterThan(200);
});

test('snap menu: nearest (off by default), quadrant and tangent with the pen', async ({ page }) => {
  await page.getByRole('button', { name: 'Režimy uchopenia' }).tap();
  const menu = page.getByRole('menu');
  for (const label of ['Koncový bod', 'Kvadrant', 'Dotyčnica', 'Najbližší bod']) await expect(menu.getByText(label)).toBeVisible();
  const nearest = menu.getByRole('checkbox', { name: 'Najbližší bod' });
  await expect(nearest).not.toBeChecked();
  await expect(menu.getByRole('checkbox', { name: 'Kvadrant' })).toBeChecked();
  await expect(menu.getByRole('checkbox', { name: 'Dotyčnica' })).toBeChecked();
  const box = (await menu.locator('label').filter({ hasText: 'Najbližší bod' }).boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await nearest.tap();
  await menu.getByRole('button', { name: 'Zavrieť' }).tap();
  await expect(menu).toBeHidden();

  await tapTool(page, 'circle');
  await keypad(page, '0,0');
  await keypad(page, '20');
  await tapTool(page, 'zoom-extents');
  await tapTool(page, 'line');
  await keypad(page, '80,0');
  const p = await pen(page);
  // Tangent from (80,0) to the circle: at angle acos(20/80) below the X axis (the top of the canvas
  // may be covered by the offline banner).
  const a = -Math.acos(20 / 80);
  const t = await toPage(page, { x: 20 * Math.cos(a), y: 20 * Math.sin(a) });
  await p.hover(t.x + 3, t.y + 2);
  await expect.poll(async () => (await state(page)).snap?.kind).toBe('tangent');
  await p.tap(t.x + 3, t.y + 2);
  // Quadrant at the bottom of the circle.
  const q = await toPage(page, { x: 0, y: -20 });
  await p.hover(q.x + 3, q.y + 2);
  await expect.poll(async () => (await state(page)).snap?.kind).toBe('quadrant');
  await p.tap(q.x + 3, q.y + 2);
  // Nearest point on the circle, away from other snaps (45° below the X axis on the left).
  const n = await toPage(page, { x: -20 * Math.SQRT1_2, y: -20 * Math.SQRT1_2 });
  await p.hover(n.x - 3, n.y + 3);
  await expect.poll(async () => (await state(page)).snap?.kind).toBe('nearest');
  await p.tap(n.x - 3, n.y + 3);
  await p.close();
  await page.locator('[data-key="esc"]').tap();
  const lines = (await state(page)).entities.filter((e) => e.kind === 'line') as unknown as { p1: Vec; p2: Vec }[];
  expect(lines).toHaveLength(3);
  expect(lines[0]!.p2.x).toBeCloseTo(20 * Math.cos(a), 9);
  expect(lines[0]!.p2.y).toBeCloseTo(20 * Math.sin(a), 9);
  expect(lines[1]!.p2.x).toBeCloseTo(0, 9);
  expect(lines[1]!.p2.y).toBeCloseTo(-20, 9);
  expect(Math.hypot(lines[2]!.p2.x, lines[2]!.p2.y)).toBeCloseTo(20, 9);
});

test('KOTALIN by selecting an object: Enter on the keypad, pen tap on the rectangle side', async ({ page }) => {
  await tapTool(page, 'rect');
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  await tapTool(page, 'zoom-extents');
  await tapTool(page, 'dimLinear');
  await expect(page.getByTestId('prompt')).toContainText('<vybrať objekt>');
  await keypad(page, '');
  await expect(page.getByTestId('prompt')).toHaveText('Vyberte úsečku na kótovanie:');
  const side = await toPage(page, { x: 100, y: 30 });
  const p = await pen(page);
  await p.tap(side.x + 2, side.y);
  await p.close();
  await keypad(page, '115,25');
  const d = (await state(page)).entities.find((e) => e.kind === 'dimension') as unknown as {
    p1: Vec;
    p2: Vec;
    rotation: number;
  };
  expect(d).toMatchObject({ p1: { x: 100, y: 0 }, p2: { x: 100, y: 50 } });
  expect(d.rotation).toBeCloseTo(Math.PI / 2, 12);
  expect((await state(page)).activeTool).toBeNull();
});
