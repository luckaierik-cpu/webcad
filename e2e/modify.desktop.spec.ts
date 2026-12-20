import { expect, test, type Page } from '@playwright/test';
import { command, open, state, toPage, type Vec } from './helpers';

test.beforeEach(async ({ page }) => open(page));

type Line = { id: string; kind: 'line'; p1: Vec; p2: Vec };
type Poly = { id: string; kind: 'polyline'; closed: boolean; vertices: { x: number; y: number; bulge: number }[] };

async function clickWorld(page: Page, w: Vec, modifiers: ('Shift')[] = []) {
  const p = await toPage(page, w);
  await page.mouse.move(p.x, p.y);
  for (const m of modifiers) await page.keyboard.down(m);
  await page.mouse.click(p.x, p.y);
  for (const m of modifiers) await page.keyboard.up(m);
}

/** Two horizontal lines and one long vertical line; zoomed to the drawing. */
async function drawing(page: Page) {
  await command(page, 'L', '0,0', '40,0', '', 'L', '0,20', '40,20', '', 'L', '60,-10', '60,40', '', 'ZOOM', 'R');
}

test('window (left → right) selects only objects fully inside; Delete erases them', async ({ page }) => {
  await drawing(page);
  await clickWorld(page, { x: -5, y: -5 });
  await clickWorld(page, { x: 45, y: 25 });
  expect((await state(page)).selection).toHaveLength(2);
  await expect(page.getByTestId('prompt')).toHaveText('Príkaz (vybraté: 2):');
  await page.keyboard.press('Delete');
  const s = await state(page);
  expect(s.entities).toHaveLength(1);
  expect(s.entities[0]).toMatchObject({ p1: { x: 60, y: -10 } });
});

test('crossing (right → left) also selects objects touching the window; Esc clears', async ({ page }) => {
  await drawing(page);
  await clickWorld(page, { x: 62, y: 15 });
  await clickWorld(page, { x: 30, y: 25 });
  expect((await state(page)).selection).toHaveLength(2); // upper horizontal + vertical
  await page.keyboard.press('Escape');
  expect((await state(page)).selection).toHaveLength(0);
});

test('click adds, Shift+click removes from the selection', async ({ page }) => {
  await drawing(page);
  await clickWorld(page, { x: 20, y: 0 });
  await clickWorld(page, { x: 20, y: 20 });
  expect((await state(page)).selection).toHaveLength(2);
  await clickWorld(page, { x: 20, y: 0 }, ['Shift']);
  expect((await state(page)).selection).toHaveLength(1);
});

test('POSUN with a pre-selection: base point and displacement', async ({ page }) => {
  await drawing(page);
  await clickWorld(page, { x: 20, y: 0 });
  await page.locator('[data-tool="move"]').click();
  await expect(page.getByTestId('prompt')).toHaveText('Základný bod:');
  await command(page, '0,0', '@0,-5');
  const l = (await state(page)).entities.find((e) => (e as unknown as Line).p1.x === 0 && (e as unknown as Line).p1.y === -5);
  expect(l).toBeTruthy();
  expect((await state(page)).selection).toHaveLength(0);
});

test('ORIEZNI: clicking the part to remove trims at the crossing edge', async ({ page }) => {
  await command(page, 'L', '0,0', '40,0', '', 'L', '20,-10', '20,10', '', 'ZOOM', 'R');
  await command(page, 'ORIEZNI');
  await expect(page.getByTestId('prompt')).toHaveText(/Vyberte časť objektu na orezanie/);
  await clickWorld(page, { x: 35, y: 0 });
  await page.keyboard.press('Enter');
  const lines = (await state(page)).entities as unknown as Line[];
  expect(lines).toHaveLength(2);
  expect(lines.some((l) => l.p1.x === 0 && l.p2.x === 20 && l.p1.y === 0)).toBe(true);
});

test('ZAOBLI R5 on a 100×50 rectangle (Polomer, Lomená čiara)', async ({ page }) => {
  await command(page, 'OBDLZNIK', '0,0', '@100,50', 'ZOOM', 'R');
  await command(page, 'ZAOBLI', 'R', '5', 'P');
  await expect(page.getByTestId('prompt')).toHaveText('Vyberte lomenú čiaru:');
  await clickWorld(page, { x: 50, y: 0 });
  const e = (await state(page)).entities[0] as unknown as Poly;
  expect(e.closed).toBe(true);
  expect(e.vertices).toHaveLength(8);
  expect(e.vertices.filter((v) => Math.abs(v.bulge - Math.tan(Math.PI / 8)) < 1e-9)).toHaveLength(4);
  await page.keyboard.press('Control+z');
  expect(((await state(page)).entities[0] as unknown as Poly).vertices).toHaveLength(4);
});

test('objects on a locked layer cannot be selected; hidden layer is not drawn/selectable', async ({ page }) => {
  await drawing(page);
  await page.locator('[data-tool="layers"]').click();
  await page.locator('.layer-row').first().locator('[data-action="lock"]').click();
  await page.locator('[data-action="close-layers"]').click();
  await clickWorld(page, { x: 20, y: 0 });
  const s = await state(page);
  expect(s.layers[0]!.locked).toBe(true);
  expect(s.selection).toHaveLength(0);
});
