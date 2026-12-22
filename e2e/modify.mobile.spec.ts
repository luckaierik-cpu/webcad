import { expect, test, type Page } from '@playwright/test';
import { keypad, open, pen, state, toPage, tapTool } from './helpers';

test.beforeEach(async ({ page }) => open(page));

type Poly = { kind: 'polyline'; vertices: { x: number; y: number; bulge: number }[] };

async function cmd(page: Page, ...texts: string[]) {
  // Typing commands on a phone uses the system keyboard; tests drive the controller like the command line does.
  for (const t of texts) {
    await page.evaluate((v) => {
      const c = window.__webcad!.controller as unknown as { setCommandText(t: string): void; submitCommandLine(): void };
      c.setCommandText(v);
      c.submitCommandLine();
    }, t);
  }
}

async function drawing(page: Page) {
  await cmd(page, 'L', '0,0', '40,0', '', 'L', '0,20', '40,20', '', 'L', '60,-10', '60,40', '', 'ZOOM', 'R');
}

test('pen drag left → right = window selection; Zmazať erases it', async ({ page }) => {
  await drawing(page);
  const p = await pen(page);
  await p.drag(await toPage(page, { x: -5, y: 25 }), await toPage(page, { x: 45, y: -5 }));
  await p.close();
  expect((await state(page)).selection).toHaveLength(2);
  await tapTool(page, 'erase');
  expect((await state(page)).entities).toHaveLength(1);
});

test('pen drag right → left = crossing selection; "Odobrať" removes with a tap', async ({ page }) => {
  await drawing(page);
  const p = await pen(page);
  await p.drag(await toPage(page, { x: 62, y: 25 }), await toPage(page, { x: 30, y: 15 }));
  expect((await state(page)).selection).toHaveLength(2);
  await page.locator('[data-action="remove-mode"]').tap();
  const onLine = await toPage(page, { x: 60, y: 30 });
  await p.tap(onLine.x, onLine.y);
  await p.close();
  expect((await state(page)).selection).toHaveLength(1);
  await page.locator('[data-action="clear-selection"]').tap();
  expect((await state(page)).selection).toHaveLength(0);
});

test('acceptance: rectangle @100,50 via keypad, ZAOBLI R5 corners with pen tap', async ({ page }) => {
  await tapTool(page, 'rect');
  await keypad(page, '0,0');
  await keypad(page, '@100,50');
  await tapTool(page, 'fillet');
  await page.locator('[data-option="radius"]').tap();
  await keypad(page, '5');
  await page.locator('[data-option="polyline"]').tap();
  await tapTool(page, 'zoom-extents');
  const edge = await toPage(page, { x: 50, y: 0.5 });
  const p = await pen(page);
  await p.tap(edge.x, edge.y);
  await p.close();
  const e = (await state(page)).entities[0] as unknown as Poly;
  expect(e.vertices).toHaveLength(8);
  expect(e.vertices[1]!.x).toBeCloseTo(5, 9);
  expect(e.vertices[1]!.y).toBeCloseTo(0, 9);
});

test('layers panel: new layer, current, color, visibility, lock – all undoable', async ({ page }) => {
  await tapTool(page, 'layers');
  const panel = page.getByTestId('layers-panel');
  await expect(panel).toBeVisible();
  await page.locator('[data-action="new-layer"]').tap();
  const row = page.locator('.layer-row').nth(1);
  await expect(row.locator('[data-action="rename"]')).toHaveValue('Vrstva1');
  await row.locator('[data-action="current"]').tap();
  await row.locator('[data-action="color"]').tap();
  await page.locator('[data-aci="1"]').tap();
  await row.locator('[data-action="visible"]').tap();
  await row.locator('[data-action="lock"]').tap();
  let s = await state(page);
  const l1 = s.layers[1]!;
  expect(l1).toMatchObject({ name: 'Vrstva1', color: 1, visible: false, locked: true });
  expect(s.currentLayerId).toBe(l1.id);
  // Rename through the field; a duplicate name is rejected.
  await row.locator('[data-action="rename"]').fill('0');
  await row.locator('[data-action="rename"]').blur();
  await expect(page.locator('.sheet-error')).toContainText('už existuje');
  await row.locator('[data-action="rename"]').fill('Osi');
  await row.locator('[data-action="rename"]').blur();
  expect((await state(page)).layers[1]!.name).toBe('Osi');
  // Every change is one undo step.
  for (let i = 0; i < 4; i++) await tapTool(page, 'undo');
  s = await state(page);
  expect(s.layers[1]).toMatchObject({ name: 'Vrstva1', color: 7, visible: true, locked: false });
  // Touch targets ≥ 44 px.
  for (const a of ['current', 'color', 'visible', 'lock', 'remove']) {
    const b = (await row.locator(`[data-action="${a}"]`).boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
});

test('a layer with objects cannot be deleted; an empty one can', async ({ page }) => {
  await cmd(page, 'L', '0,0', '10,0', '');
  await tapTool(page, 'layers');
  await expect(page.locator('.layer-row').first().locator('[data-action="remove"]')).toBeDisabled();
  await page.locator('[data-action="new-layer"]').tap();
  await page.locator('.layer-row').nth(1).locator('[data-action="remove"]').tap();
  expect((await state(page)).layers).toHaveLength(1);
});

test('Mierka from the Upraviť tab: factor 2, Referencia 20 → 5, Späť/Znovu', async ({ page }) => {
  await cmd(page, 'L', '0,0', '10,0', '', 'ZOOM', 'R');
  const p = await pen(page);
  const onLine = await toPage(page, { x: 5, y: 0 });
  await p.tap(onLine.x, onLine.y);
  await p.close();
  await tapTool(page, 'scale');
  expect((await state(page)).activeTool).toBe('scale');
  await keypad(page, '0,0');
  await keypad(page, '0');
  expect((await state(page)).entities[0]).toMatchObject({ p2: { x: 10, y: 0 } }); // factor 0 rejected
  await keypad(page, '2');
  expect((await state(page)).entities[0]).toMatchObject({ p2: { x: 20, y: 0 } });
  const p2 = await pen(page);
  const on2 = await toPage(page, { x: 5, y: 0 });
  await p2.tap(on2.x, on2.y);
  await p2.close();
  await tapTool(page, 'scale');
  await keypad(page, '0,0');
  await page.locator('[data-option="reference"]').tap();
  await keypad(page, '20');
  await keypad(page, '5');
  expect((await state(page)).entities[0]).toMatchObject({ p2: { x: 5, y: 0 } });
  await tapTool(page, 'undo');
  expect((await state(page)).entities[0]).toMatchObject({ p2: { x: 20, y: 0 } });
  await tapTool(page, 'redo');
  expect((await state(page)).entities[0]).toMatchObject({ p2: { x: 5, y: 0 } });
});

test('Pole from the Upraviť tab: rectangular 2 × 3 and polar 4 × 360°, Späť/Znovu', async ({ page }) => {
  await cmd(page, 'C', '20,0', '3', 'ZOOM', 'R');
  const pickCircle = async () => {
    const p = await pen(page);
    const at = await toPage(page, { x: 23, y: 0 });
    await p.tap(at.x, at.y);
    await p.close();
  };
  await pickCircle();
  await tapTool(page, 'array');
  expect((await state(page)).activeTool).toBe('array');
  await page.locator('[data-option="rectangular"]').tap();
  for (const v of ['2', '3', '10', '15']) await keypad(page, v);
  let ents = (await state(page)).entities;
  expect(ents).toHaveLength(6);
  expect(ents[5]).toMatchObject({ kind: 'circle', center: { x: 50, y: 10 }, r: 3 });
  await tapTool(page, 'undo');
  expect((await state(page)).entities).toHaveLength(1);
  await tapTool(page, 'redo');
  expect((await state(page)).entities).toHaveLength(6);
  await tapTool(page, 'undo');

  await pickCircle();
  await tapTool(page, 'array');
  await page.locator('[data-option="polar"]').tap();
  await keypad(page, '0,0');
  await keypad(page, '4');
  await page.locator('[data-key="enter"]').tap(); // default 360°
  ents = (await state(page)).entities;
  expect(ents).toHaveLength(4);
  const c = ents[2]!.center as { x: number; y: number };
  expect(c.x).toBeCloseTo(-20, 9);
  expect(c.y).toBeCloseTo(0, 9);
});

test('Rozložiť and Spojiť from the Upraviť tab: rectangle → 4 lines → closed polyline, Späť/Znovu', async ({ page }) => {
  await cmd(page, 'REC', '0,0', '40,20', 'ZOOM', 'R');
  const p = await pen(page);
  const kinds = async () => (await state(page)).entities.map((e) => e.kind);
  const selectAll = async () => p.drag(await toPage(page, { x: -2, y: 22 }), await toPage(page, { x: 42, y: -2 }));
  await selectAll();
  await tapTool(page, 'explode');
  expect(await kinds()).toEqual(['line', 'line', 'line', 'line']);
  await selectAll();
  await tapTool(page, 'join');
  await p.close();
  expect(await kinds()).toEqual(['polyline']);
  expect((await state(page)).entities[0]).toMatchObject({ closed: true });
  await tapTool(page, 'undo');
  expect(await kinds()).toHaveLength(4);
  await tapTool(page, 'redo');
  expect(await kinds()).toEqual(['polyline']);
});

test('Spojiť with the Tolerancia button: the selection stays, a 0.01 mm gap closes', async ({ page }) => {
  await cmd(page, 'CIARA', '0,0', '20,0', '', 'CIARA', '20.01,0', '40,10', '', 'ZOOM', 'R');
  await tapTool(page, 'join');
  const p = await pen(page);
  await p.drag(await toPage(page, { x: -2, y: 12 }), await toPage(page, { x: 42, y: -2 }));
  await p.close();
  expect((await state(page)).selection).toHaveLength(2);
  await expect(page.locator('[data-action="clear-selection"]')).toBeVisible();
  await page.locator('[data-option="tolerance"]').tap();
  await keypad(page, '0.01');
  expect((await state(page)).selection).toHaveLength(2);
  await page.locator('[data-key="enter"]').tap();
  expect((await state(page)).entities.map((e) => e.kind)).toEqual(['polyline']);
  expect((await state(page)).selection).toHaveLength(0);
});
