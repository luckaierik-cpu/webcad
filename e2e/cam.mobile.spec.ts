/** CNC tab on the phone: program setup, tools, undo, project file. Values are test inputs only. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { history, keypad, open, state, tapTool, toPage, withoutSavePicker } from './helpers';

test.beforeEach(async ({ page }) => {
  await withoutSavePicker(page);
  await open(page);
});

const cam = async (page: Page) => (await state(page)).cam;
const panel = (page: Page) => page.getByTestId('cam-panel');

/** Fills a field of a CNC panel and confirms it with Enter. */
async function fill(page: Page, scope: string, field: string, value: string): Promise<void> {
  const input = panel(page).locator(`${scope} [data-field="${field}"]`);
  await input.tap();
  await input.fill(value);
  await input.press('Enter');
}

test('a new project has nothing entered; setup and tools are entered, saved and opened again', async ({ page }) => {
  expect(await cam(page)).toEqual({ tncVersion: null, stock: null, datum: null, safeZ: null, tools: [], operations: [] });

  await tapTool(page, 'stock');
  await keypad(page, '-1,-1');
  await keypad(page, '201,101');
  await keypad(page, '0');
  await keypad(page, '-20');
  await tapTool(page, 'datum');
  await keypad(page, '0,0');
  const stock = { min: { x: -1, y: -1, z: -20 }, max: { x: 201, y: 101, z: 0 } };
  expect(await cam(page)).toMatchObject({ stock, datum: { x: 0, y: 0 } });
  // Both are drawn where they belong.
  await expect.poll(async () => (await state(page)).camDrawn?.datum ?? null).not.toBeNull();
  const drawn = (await state(page)).camDrawn!;
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const zero = await toPage(page, { x: 0, y: 0 });
  const corner = await toPage(page, { x: 201, y: 101 });
  expect(drawn.datum!.x + box.x).toBeCloseTo(zero.x, 3);
  expect(drawn.datum!.y + box.y).toBeCloseTo(zero.y, 3);
  expect(drawn.stock!.max.x + box.x).toBeCloseTo(corner.x, 3);

  await tapTool(page, 'camSetup');
  await expect(panel(page)).toContainText('202 × 102 × 20 mm, Z od -20 do 0');
  const version = panel(page).locator('[data-field="tncVersion"]');
  await expect(version).toHaveValue('');
  await version.selectOption('17');
  await fill(page, '', 'safeZ', '100');

  await tapTool(page, 'camTools');
  await panel(page).locator('[data-action="new-tool"]').tap();
  expect((await cam(page)).tools).toEqual([{ id: 't1', number: null, radius: null, speed: null, feed: null }]);
  const row = '[data-cam-tool="t1"]';
  await fill(page, row, 'number', '5');
  await fill(page, row, 'radius', '5,9'); // decimal comma of the Slovak keyboard
  await fill(page, row, 'speed', '800');
  await fill(page, row, 'feed', '120');
  const tool = { id: 't1', number: 5, radius: 5.9, speed: 800, feed: 120 };
  expect(await cam(page)).toMatchObject({ tncVersion: 17, safeZ: 100, tools: [tool] });

  // Wrong values are refused with a reason and the old value stays.
  await fill(page, row, 'number', '5.5');
  await expect(panel(page).getByRole('alert')).toContainText('celé číslo od 1 do 32767');
  await fill(page, row, 'feed', '-3');
  await expect(panel(page).getByRole('alert')).toContainText('väčšie ako 0');
  expect((await cam(page)).tools).toEqual([tool]);
  await expect(panel(page).locator(`${row} [data-field="feed"]`)).toHaveValue('120');
  // Emptied = not entered.
  await fill(page, row, 'feed', '');
  expect((await cam(page)).tools[0]!.feed).toBeNull();
  await panel(page).locator('[data-action="close-cam"]').tap();
  await tapTool(page, 'undo');
  expect((await cam(page)).tools).toEqual([tool]);

  const before = await cam(page);
  const [download] = await Promise.all([page.waitForEvent('download'), tapTool(page, 'save')]);
  const text = readFileSync((await download.path())!, 'utf8');
  await tapTool(page, 'newDrawing');
  expect((await cam(page)).tools).toEqual([]);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tapTool(page, 'open')]);
  await chooser.setFiles({ name: 'diel.webcad.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect.poll(async () => (await cam(page)).tools.length).toBe(1);
  expect(await cam(page)).toEqual(before);
});

test('a project of version 1 opens with its drawing and no CNC data', async ({ page }) => {
  const text = readFileSync('src/io/fixtures/projekt-v1.webcad.json');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tapTool(page, 'open')]);
  await chooser.setFiles({ name: 'stary.webcad.json', mimeType: 'application/json', buffer: text });
  await expect.poll(async () => (await state(page)).entities.length).toBe(16);
  expect(await history(page)).toContain('Otvorené: stary.webcad.json');
  expect(await cam(page)).toMatchObject({ tncVersion: null, tools: [] });
});

test('drilling: holes from DIERY, values entered in the list of operations, order, undo', async ({ page }) => {
  await page.locator('[data-action="menu"]').tap();
  await page.locator('[data-menu="open-sample"]').tap();
  await tapTool(page, 'camTools');
  await panel(page).locator('[data-action="new-tool"]').tap();
  await fill(page, '[data-cam-tool="t1"]', 'number', '5');
  await panel(page).locator('[data-action="close-cam"]').tap();

  const addOperation = async (cycle: number) => {
    await tapTool(page, 'holes');
    await page.locator('[data-option="12"]').tap();
    await page.locator('[data-key="enter"]').tap();
    await tapTool(page, 'drill');
    await page.locator(`[data-option="${cycle}"]`).tap();
    await expect(panel(page)).toHaveAttribute('data-panel', 'operations');
  };
  await addOperation(200);
  const op = '[data-operation="o1"]';
  await expect(panel(page).locator(op)).toContainText('1. Vŕtanie 200 – 4× Ø12');
  // Nothing is prefilled.
  for (const v of await panel(page).locator(`${op} [data-field]`).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))) expect(v).toBe('');

  await panel(page).locator(`${op} [data-field="tool"]`).selectOption('t1');
  await panel(page).locator(`${op} [data-field="coolant"]`).selectOption('1');
  const values = { Q200: 2, Q201: -20, Q202: 5, Q210: 0, Q203: 0, Q204: 50, Q211: 0.2 };
  for (const [q, v] of Object.entries(values)) await fill(page, op, q, String(v).replace('.', ','));
  await panel(page).locator(`${op} [data-field="Q395"]`).selectOption('0');
  expect((await cam(page)).operations[0]).toMatchObject({ toolId: 't1', coolant: true, q: { ...values, Q395: 0 } });

  // A positive depth is refused and the entered one stays.
  await fill(page, op, 'Q201', '20');
  await expect(panel(page).getByRole('alert')).toContainText('musí byť záporná');
  expect((await cam(page)).operations[0]!.q.Q201).toBe(-20);
  await panel(page).locator('[data-action="close-cam"]').tap();

  await addOperation(240);
  await panel(page).locator('[data-operation="o2"] [data-action="operation-up"]').tap();
  expect((await cam(page)).operations.map((o) => o.cycle)).toEqual([240, 200]);
  await panel(page).locator('[data-operation="o2"] [data-action="remove-operation"]').tap();
  expect((await cam(page)).operations.map((o) => o.id)).toEqual(['o1']);
  await panel(page).locator('[data-action="close-cam"]').tap();
  await tapTool(page, 'undo');
  await tapTool(page, 'undo');
  expect((await cam(page)).operations.map((o) => o.cycle)).toEqual([200, 240]);
});

test('panels do not stay over the drawing: a drawing command closes them, layers replace them', async ({ page }) => {
  await expect(page.getByTestId('keypad')).toBeVisible();
  await tapTool(page, 'camSetup');
  await expect(panel(page)).toBeVisible();
  await expect(page.getByTestId('keypad')).toHaveCount(0); // room for the panel
  await panel(page).locator('[data-action="set-datum"]').tap();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId('keypad')).toBeVisible();
  expect((await state(page)).activeTool).toBe('datum');
  await page.locator('[data-key="esc"]').tap();
  await tapTool(page, 'camTools');
  await tapTool(page, 'layers');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId('layers-panel')).toBeVisible();
});
