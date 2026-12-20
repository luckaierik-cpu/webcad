import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { history, keypad, open, pen, state, toPage, withoutSavePicker } from './helpers';

test.beforeEach(async ({ page }) => {
  await withoutSavePicker(page);
  await open(page);
});

test('acceptance: rectangle @100,50, ZAOBLI R5, dimensions, DXF export – toolbar, keypad and pen only', async ({ page }) => {
  await page.locator('[data-tool="rect"]').tap();
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  await page.locator('[data-tool="fillet"]').tap();
  await page.locator('[data-option="radius"]').tap();
  await keypad(page, '5');
  await page.locator('[data-option="polyline"]').tap();
  await page.locator('[data-tool="zoom-extents"]').tap();
  const p = await pen(page);
  const edge = await toPage(page, { x: 50, y: 0.5 });
  await p.tap(edge.x, edge.y);
  await expect.poll(async () => ((await state(page)).entities[0] as unknown as { vertices: unknown[] }).vertices.length).toBe(8);

  // Horizontal 100 (location typed) and vertical 50 (location by pen: right of the rectangle → vertical).
  await page.locator('[data-tool="dimLinear"]').tap();
  await keypad(page, '0,0');
  await keypad(page, '100,0');
  await keypad(page, '50,-10');
  await page.locator('[data-tool="dimLinear"]').tap();
  await keypad(page, '100,0');
  await keypad(page, '100,50');
  const right = await toPage(page, { x: 108, y: 25 });
  await p.tap(right.x, right.y);
  // Radius of the bottom-right fillet arc (center 95,5) picked with the pen.
  await page.locator('[data-tool="dimRadius"]').tap();
  const onArc = await toPage(page, { x: 95 + 5 * Math.SQRT1_2, y: 5 - 5 * Math.SQRT1_2 });
  await p.tap(onArc.x, onArc.y);
  await keypad(page, '108,-6');
  await p.close();
  const dims = (await state(page)).entities.filter((e) => e.kind === 'dimension');
  expect(dims.map((d) => d.dimType)).toEqual(['linear', 'linear', 'radius']);
  const h = await history(page);
  for (const t of ['Kóta: 100', 'Kóta: 50', 'Kóta: R5']) expect(h).toContain(t);

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-tool="dxfExport"]').tap()]);
  expect(download.suggestedFilename()).toBe('vykres.dxf');
  if (process.env.DXF_E2E_OUT) await download.saveAs(process.env.DXF_E2E_OUT);
  const dxf = readFileSync((await download.path())!, 'latin1');
  expect(dxf).toContain('AC1009');
  expect(dxf.match(/\n\s*0\r?\nDIMENSION\r?\n/g)).toHaveLength(3);
  expect(dxf).toContain('\nR5\r\n');
  expect(dxf).not.toContain('LWPOLYLINE');
});

test('save via toolbar downloads JSON; restore banner after reload has 44 px buttons', async ({ page }) => {
  await page.locator('[data-tool="circle"]').tap();
  await keypad(page, '0,0');
  await keypad(page, '10');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-tool="save"]').tap()]);
  expect(download.suggestedFilename()).toBe('vykres.webcad.json');
  // Change after saving → unsaved again → offered after reload.
  await page.locator('[data-tool="circle"]').tap();
  await keypad(page, '30,0');
  await keypad(page, '5');
  await expect.poll(async () => (await state(page)).autosavePending).toBe(false);
  await page.reload();
  await page.waitForFunction(() => window.__webcad !== undefined);
  const banner = page.getByTestId('restore-banner');
  await expect(banner).toBeVisible();
  for (const b of await banner.getByRole('button').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  await banner.getByRole('button', { name: 'Obnoviť' }).tap();
  expect((await state(page)).entities).toHaveLength(2);
  expect((await state(page)).fileName).toBe('vykres');
});
