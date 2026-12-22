import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { command, history, open, state, withoutSavePicker } from './helpers';

test.beforeEach(async ({ page }) => {
  await withoutSavePicker(page);
  await open(page);
});

const TEXT = 'Čap Ø12 ±0,1 – ľščťžýáíéúäôňďĺŕ 45°';

test('TEXT typed with real keys: Space is a character; also when the focus is on the canvas', async ({ page }) => {
  await command(page, 'DT', '5,5', '4', '0');
  await expect(page.locator('#cmd')).toBeFocused();
  await page.keyboard.type('Diel cislo 1');
  await page.keyboard.press('Enter');
  expect((await state(page)).entities[0]).toMatchObject({ value: 'Diel cislo 1', height: 4 });
  await command(page, 'DT', '5,15', '', '');
  await page.locator('#cmd').blur();
  await page.keyboard.type('a b');
  await page.keyboard.press('Enter');
  expect((await state(page)).entities[1]).toMatchObject({ value: 'a b' });
});

test('DXF export and import keep the text with diacritics; checked by ezdxf', async ({ page }) => {
  await command(page, 'DT', '10,20', '5', '30');
  await page.locator('#cmd').fill(TEXT);
  await page.locator('#cmd').press('Enter');
  const [download] = await Promise.all([page.waitForEvent('download'), command(page, 'DXFOUT')]);
  const path = test.info().outputPath('text.dxf');
  await download.saveAs(path);
  const out = execFileSync('python3', ['scripts/check-text.py', path, TEXT, '10', '20', '5', '30'], { encoding: 'utf8' });
  expect(out).toContain('OK:');

  await command(page, 'NOVY');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), command(page, 'DXFIN')]);
  await chooser.setFiles({ name: 'text.dxf', mimeType: 'application/dxf', buffer: readFileSync(path) });
  await expect.poll(async () => (await state(page)).entities).toHaveLength(1);
  const e = (await state(page)).entities[0] as unknown as { angle: number };
  expect(e).toMatchObject({ kind: 'text', value: TEXT, height: 5, pos: { x: 10, y: 20 } });
  expect(e.angle).toBeCloseTo(Math.PI / 6, 9);
  expect(await history(page)).not.toContain('Preskočené');
});
