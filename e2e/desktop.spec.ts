import { expect, test } from '@playwright/test';
import { command, open, state, toPage } from './helpers';

test.beforeEach(async ({ page }) => open(page));

test('Slovak UI is shown', async ({ page }) => {
  await expect(page.getByRole('button', { name: /Obdĺžnik/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Kružnica/ })).toBeVisible();
  await expect(page.locator('[data-toggle="ortho"]')).toHaveText('ORTO');
});

test('rectangle via command line with @100,50', async ({ page }) => {
  await command(page, 'OBDLZNIK', '0,0', '@100,50');
  const s = await state(page);
  expect(s.entities).toHaveLength(1);
  const e = s.entities[0] as unknown as { kind: string; closed: boolean; vertices: { x: number; y: number }[] };
  expect(e.kind).toBe('polyline');
  expect(e.closed).toBe(true);
  expect(e.vertices.map((v) => [v.x, v.y])).toEqual([
    [0, 0],
    [100, 0],
    [100, 50],
    [0, 50],
  ]);
  await expect(page.getByTestId('prompt')).toHaveText('Príkaz:');
});

test('typing anywhere goes to the command line (AutoCAD style), space acts as Enter', async ({ page }) => {
  await page.getByTestId('canvas').click({ position: { x: 10, y: 10 } });
  await page.keyboard.type('c');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('prompt')).toHaveText('Stred kružnice:');
  await page.keyboard.type('0,0');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('prompt')).toHaveText('Polomer kružnice alebo [Priemer]:');
  await page.keyboard.type('25');
  await page.keyboard.press('Enter');
  expect((await state(page)).entities[0]).toMatchObject({ kind: 'circle', r: 25 });
});

test('line by mouse clicks snaps to rectangle endpoint and midpoint', async ({ page }) => {
  await command(page, 'REC', '0,0', '@100,50', 'ZOOM', 'R', 'L');
  const near = await toPage(page, { x: 100.8, y: 49.5 }); // near the corner, inside the aperture
  await page.mouse.move(near.x, near.y);
  await page.mouse.click(near.x, near.y);
  const mid = await toPage(page, { x: 49.7, y: 0.3 }); // within the 10 px aperture
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.press('Escape');
  const line = (await state(page)).entities.find((e) => e.kind === 'line') as unknown as { p1: { x: number; y: number }; p2: { x: number; y: number } };
  expect(line.p1).toEqual({ x: 100, y: 50 });
  expect(line.p2).toEqual({ x: 50, y: 0 });
});

test('ORTO constrains picked points; F8 toggles', async ({ page }) => {
  await command(page, 'L', '0,0');
  await page.keyboard.press('F8');
  await expect(page.locator('[data-toggle="ortho"]')).toHaveClass(/on/);
  const p = await toPage(page, { x: 40, y: 7 });
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press('Escape');
  const line = (await state(page)).entities[0] as unknown as { p2: { x: number; y: number } };
  expect(line.p2.y).toBe(0);
  expect(line.p2.x).toBeGreaterThan(30);
});

test('undo / redo with keyboard and toolbar', async ({ page }) => {
  await command(page, 'C', '0,0', '10');
  await command(page, 'C', '0,0', '20');
  await page.locator('body').press('Control+z');
  expect((await state(page)).entities).toHaveLength(1);
  await page.locator('[data-tool="undo"]').click();
  expect((await state(page)).entities).toHaveLength(0);
  await page.locator('body').press('Control+y');
  await page.locator('[data-tool="redo"]').click();
  expect((await state(page)).entities).toHaveLength(2);
});

test('wheel zooms around the cursor, middle button pans', async ({ page }) => {
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const at = { x: box.x + 300, y: box.y + 200 };
  const before = await state(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, -500);
  await page.waitForTimeout(50);
  const zoomed = await state(page);
  expect(zoomed.camera.scale).toBeGreaterThan(before.camera.scale);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(at.x + 100, at.y + 50, { steps: 5 });
  await page.mouse.up({ button: 'middle' });
  const panned = await state(page);
  expect(panned.camera.cx).toBeLessThan(zoomed.camera.cx);
  expect(panned.camera.cy).toBeGreaterThan(zoomed.camera.cy);
});

test('pline and arc draw; options are clickable', async ({ page }) => {
  await command(page, 'PL', '0,0', '50,0', '50,50');
  await page.locator('[data-option="close"]').click();
  await command(page, 'A', '0,0', '10,10', '20,0');
  const kinds = (await state(page)).entities.map((e) => e.kind);
  expect(kinds).toEqual(['polyline', 'arc']);
  expect((await state(page)).entities[0]).toMatchObject({ closed: true });
});

test('works offline after the first visit (service worker)', async ({ page, context }) => {
  // clientsClaim: the worker takes control during the first visit.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('prompt')).toHaveText('Príkaz:');
  await command(page, 'REC', '0,0', '@10,10');
  expect((await state(page)).entities).toHaveLength(1);
  await context.setOffline(false);
});
