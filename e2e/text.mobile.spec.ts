import { expect, test, type Page } from '@playwright/test';
import { keypad, open, pen, state, tapTool, toPage } from './helpers';

test.beforeEach(async ({ page }) => open(page));

const cmd = '#cmd';
/** What Android looks at to show the keyboard: a focused field with a text input mode. */
const keyboard = (page: Page) =>
  page.locator(cmd).evaluate((el) => document.activeElement === el && (el as HTMLInputElement).inputMode === 'text');

async function addText(page: Page, at: string, height: string, angle: string, value: string) {
  await tapTool(page, 'text');
  await keypad(page, at);
  await keypad(page, height);
  await keypad(page, angle);
  await expect.poll(() => keyboard(page)).toBe(true);
  await page.locator(cmd).pressSequentially(value);
  await page.locator(cmd).press('Enter');
}

test('Text: point, height and angle on the keypad, content on the system keyboard; Späť/Znovu', async ({ page }) => {
  await addText(page, '10,20', '8', '0', 'Čap Ø12 ľavý');
  const s = await state(page);
  expect(s.entities).toHaveLength(1);
  expect(s.entities[0]).toMatchObject({ kind: 'text', pos: { x: 10, y: 20 }, height: 8, angle: 0, value: 'Čap Ø12 ľavý' });
  expect(s.activeTool).toBeNull();
  // The keyboard closes again and the keypad takes over.
  await expect.poll(() => keyboard(page)).toBe(false);
  // Drawn with its height in mm at the current zoom.
  await expect.poll(async () => (await state(page)).texts.length).toBe(1);
  const d = await state(page);
  expect(d.texts[0]!.px).toBeCloseTo(8 * d.camera.scale, 6);
  await tapTool(page, 'undo');
  expect((await state(page)).entities).toHaveLength(0);
  await tapTool(page, 'redo');
  expect((await state(page)).entities).toHaveLength(1);
});

test('the typed text is previewed; Esc cancels and closes the keyboard', async ({ page }) => {
  await tapTool(page, 'text');
  await keypad(page, '10,20');
  await keypad(page, '');
  await keypad(page, '');
  await expect.poll(() => keyboard(page)).toBe(true);
  await page.locator(cmd).pressSequentially('A b');
  await expect.poll(async () => (await state(page)).texts.map((t) => t.value)).toEqual(['A b']);
  await page.locator('[data-key="esc"]').tap();
  await expect.poll(() => keyboard(page)).toBe(false);
  await expect.poll(async () => (await state(page)).texts).toHaveLength(0);
  expect((await state(page)).entities).toHaveLength(0);
});

test('Upraviť text: pen tap opens the keyboard with the old content; height by its button', async ({ page }) => {
  await addText(page, '0,0', '10', '0', 'Diel A');
  await tapTool(page, 'zoom-extents');
  await tapTool(page, 'editText');
  const p = await pen(page);
  const at = await toPage(page, { x: 12, y: 5 });
  await p.tap(at.x, at.y);
  await p.close();
  await expect(page.locator(cmd)).toHaveValue('Diel A');
  await expect.poll(() => keyboard(page)).toBe(true);
  await page.locator(cmd).fill('Diel Ž');
  await page.locator('[data-option="height"]').tap();
  await keypad(page, '6');
  await expect(page.locator(cmd)).toHaveValue('Diel Ž');
  await page.locator(cmd).press('Enter');
  expect((await state(page)).entities[0]).toMatchObject({ value: 'Diel Ž', height: 6 });
  await page.locator('[data-key="enter"]').tap();
  expect((await state(page)).activeTool).toBeNull();
  await tapTool(page, 'undo');
  expect((await state(page)).entities[0]).toMatchObject({ value: 'Diel A', height: 10 });
});

test('Zrkadliť a text with the pen: it stays readable', async ({ page }) => {
  await addText(page, '10,0', '10', '0', 'Diel');
  await tapTool(page, 'zoom-extents');
  const p = await pen(page);
  const at = await toPage(page, { x: 15, y: 5 });
  await p.tap(at.x, at.y);
  await p.close();
  expect((await state(page)).selection).toHaveLength(1);
  await tapTool(page, 'mirror');
  await keypad(page, '0,0');
  await keypad(page, '0,10');
  await page.locator('[data-option="yes"]').tap();
  const e = (await state(page)).entities[0] as unknown as { value: string; angle: number; pos: { x: number } };
  expect(e.value).toBe('Diel');
  expect(Math.cos(e.angle)).toBeCloseTo(1, 12);
  expect(e.pos.x).toBeLessThan(-10);
});
