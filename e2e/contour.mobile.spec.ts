import { expect, test } from '@playwright/test';
import { history, keypad, open, pen, state, tapTool, toPage } from './helpers';

test.beforeEach(async ({ page }) => {
  await open(page);
});

async function draw(page: import('@playwright/test').Page, ...lines: string[]) {
  for (const l of lines) {
    await page.locator('#cmd').fill(l);
    await page.locator('#cmd').press('Enter');
  }
}

test('Kontúra: a pen tap on an edge selects the loop, the branch is asked, the selection stays', async ({ page }) => {
  // Two squares with a common edge.
  await draw(page, 'CIARA', '0,0', '20,0', '20,20', '0,20', 'Z', 'CIARA', '20,0', '40,0', '40,20', '20,20', '', 'ZOOM', 'R');
  await tapTool(page, 'contour');
  const p = await pen(page);
  const tap = async (x: number, y: number) => {
    const at = await toPage(page, { x, y });
    await p.tap(at.x, at.y);
  };
  await tap(10, 0);
  expect((await state(page)).marks).toEqual([{ kind: 'branch', point: { x: 20, y: 0 } }]);
  await tap(20, 10);
  await tap(10, 20); // branch at 20,20
  await p.close();
  expect(await history(page)).toContain('plocha 400 mm², objekty: 4');
  await page.locator('[data-key="enter"]').tap();
  const s = await state(page);
  expect(s.selection).toHaveLength(4);
  expect(s.activeTool).toBeNull();
  await expect(page.getByTestId('prompt')).toHaveText('Príkaz (vybraté: 4):');
  await tapTool(page, 'erase');
  expect((await state(page)).entities).toHaveLength(3);
});

test('Kontúra: a 0.5 mm gap is marked in the drawing, also out of view; Esc removes the mark', async ({ page }) => {
  await draw(page, 'CIARA', '0,0', '20,0', '', 'CIARA', '20,0.5', '20,20', '0,0', '', 'ZOOM', 'R', 'ZOOM', 'O', '8,-2', '12,2');
  await tapTool(page, 'contour');
  const p = await pen(page);
  const at = await toPage(page, { x: 10, y: 0 });
  await p.tap(at.x, at.y);
  await p.close();
  expect(await history(page)).toContain('Kontúra nie je uzavretá: v bode 20, 0');
  const s = await state(page);
  expect(s.marks).toEqual([{ kind: 'end', point: { x: 20, y: 0 } }]);
  // The view moved so that the mark can be seen; it is really drawn.
  const m = await toPage(page, { x: 20, y: 0 });
  const box = (await page.getByTestId('canvas').boundingBox())!;
  expect(m.x).toBeLessThan(box.x + box.width);
  await expect
    .poll(() =>
      page.getByTestId('canvas').evaluate((el, [x, y]) => {
        const c = el as HTMLCanvasElement;
        const k = c.width / c.getBoundingClientRect().width;
        const d = c.getContext('2d')!.getImageData(Math.round((x! - 16) * k), Math.round((y! - 16) * k), Math.round(32 * k), Math.round(32 * k)).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i]! > 230 && d[i + 1]! < 110 && d[i + 2]! < 140) n++;
        return n;
      }, [m.x - box.x, m.y - box.y]),
    )
    .toBeGreaterThan(50);
  await page.locator('[data-key="enter"]').tap();
  expect((await state(page)).marks).toHaveLength(1);
  await page.locator('[data-key="esc"]').tap();
  expect((await state(page)).marks).toHaveLength(0);
});

test('Kontúra: the tolerance by its button', async ({ page }) => {
  await tapTool(page, 'contour');
  await page.locator('[data-option="tolerance"]').tap();
  await keypad(page, '0.2');
  await expect(page.getByTestId('prompt')).toHaveText('Ťuknite na hranu kontúry (Enter = koniec) alebo [Tolerancia]:');
});

test('Diery: the button of a diameter selects the group', async ({ page }) => {
  await page.locator('[data-action="menu"]').tap();
  await page.locator('[data-menu="open-sample"]').tap();
  await expect.poll(async () => (await state(page)).entities.length).toBeGreaterThan(10);
  await tapTool(page, 'holes');
  expect(await history(page)).toContain('Diery: 5 (4× Ø12, 1× Ø40).');
  await page.locator('[data-option="12"]').tap();
  await page.locator('[data-key="enter"]').tap();
  expect((await state(page)).selection).toHaveLength(4);
});

test('Kontrola: the gap is marked; joined with the tolerance the drawing is clean', async ({ page }) => {
  await draw(page, 'CIARA', '0,0', '40,0', '', 'CIARA', '40,0.5', '40,30', '0,0', '', 'KRUZNICA', '30,10', '4', 'KRUZNICA', '34,10', '3', 'ZOOM', 'R');
  await tapTool(page, 'check');
  expect(await history(page)).toContain('Medzera 0.5 mm v bode 40, 0.25');
  expect((await state(page)).marks.map((m) => m.kind).sort()).toEqual(['crossing', 'crossing', 'gap']);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.locator('[data-option="tolerance"]').tap();
  await keypad(page, '0.5');
  // Closed now: only the two crossing holes are left.
  expect((await state(page)).marks.map((m) => m.kind)).toEqual(['crossing', 'crossing']);
  await page.locator('[data-key="enter"]').tap();
  expect((await state(page)).marks).toHaveLength(2);
  await page.locator('[data-key="esc"]').tap();
  expect((await state(page)).marks).toHaveLength(0);
});
