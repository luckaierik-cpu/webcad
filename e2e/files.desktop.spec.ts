import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { command, history, open, state, toPage, withoutSavePicker } from './helpers';

const AUTOSAVE_KEY = 'webcad.autosave.v1';

async function clickWorld(page: Page, w: { x: number; y: number }) {
  const p = await toPage(page, w);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
}

async function rectangleWithDimensions(page: Page) {
  await command(page, 'OBDLZNIK', '0,0', '@100,50', 'KRUZNICA', '30,25', '8');
  await command(page, 'DLI', '0,0', '100,0', '50,-10', 'DLI', '100,0', '100,50', 'V', '110,25');
  await command(page, 'DAL', '0,50', '7.5,60', '-5,55');
}

test.describe('dimensions', () => {
  test.beforeEach(async ({ page }) => open(page));

  test('linear, aligned, radius and diameter with STN decimal comma', async ({ page }) => {
    await rectangleWithDimensions(page);
    await command(page, 'ZOOM', 'R', 'KOTAPOL');
    await clickWorld(page, { x: 38, y: 25 });
    await command(page, '50,40');
    await command(page, 'KOTAPRIEM');
    await clickWorld(page, { x: 30, y: 17 });
    await command(page, '30,25');
    const dims = (await state(page)).entities.filter((e) => e.kind === 'dimension');
    expect(dims.map((d) => d.dimType)).toEqual(['linear', 'linear', 'aligned', 'radius', 'diameter']);
    const h = await history(page);
    for (const t of ['Kóta: 100', 'Kóta: 50', 'Kóta: 12,5', 'Kóta: R8', 'Kóta: Ø16']) expect(h).toContain(t);
    // Undo removes the last dimension; dimensions are not snap targets for later commands.
    await page.keyboard.press('Control+z');
    expect((await state(page)).entities.filter((e) => e.kind === 'dimension')).toHaveLength(4);
  });

  test('a dimension can be selected by a window, moved and erased like other objects', async ({ page }) => {
    await command(page, 'DLI', '0,0', '100,0', '50,-10', 'ZOOM', 'R');
    // Window just around the dimension (ZOOM R fits it to the canvas width).
    await clickWorld(page, { x: -2, y: -13 });
    await clickWorld(page, { x: 102, y: 1 });
    expect((await state(page)).selection).toHaveLength(1);
    await command(page, 'POSUN', '0,0', '0,-5');
    expect((await state(page)).entities[0]).toMatchObject({ kind: 'dimension', loc: { x: 50, y: -15 } });
    await clickWorld(page, { x: 50, y: -15 });
    await page.keyboard.press('Delete');
    expect((await state(page)).entities).toHaveLength(0);
  });
});

test.describe('project files and autosave', () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
    await open(page);
  });

  test('ULOZ downloads the project JSON; OTVOR loads it back (undoable)', async ({ page }) => {
    await rectangleWithDimensions(page);
    const [download] = await Promise.all([page.waitForEvent('download'), command(page, 'ULOZ')]);
    expect(download.suggestedFilename()).toBe('vykres.webcad.json');
    const json = JSON.parse(readFileSync((await download.path())!, 'utf8'));
    expect(json).toMatchObject({ format: 'webcad', version: 1, units: 'mm' });
    expect(json.entities).toHaveLength(5);
    expect(await history(page)).toContain('Uložené: vykres.webcad.json');
    expect((await state(page)).dirty).toBe(false);

    await command(page, 'NOVY');
    expect((await state(page)).entities).toHaveLength(0);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), command(page, 'OTVOR')]);
    await chooser.setFiles({ name: 'diel.webcad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
    await expect.poll(async () => (await state(page)).entities.length).toBe(5);
    const s = await state(page);
    expect(s.fileName).toBe('diel');
    expect(s.dirty).toBe(false);
    expect(await history(page)).toContain('Otvorené: diel.webcad.json');
    // Undo returns to the empty drawing from NOVY, second undo to the original drawing.
    await page.keyboard.press('Control+z');
    expect((await state(page)).entities).toHaveLength(0);
    await page.keyboard.press('Control+z');
    expect((await state(page)).entities).toHaveLength(5);
  });

  test('OTVOR reports an invalid file and keeps the drawing', async ({ page }) => {
    await command(page, 'KRUZNICA', '0,0', '5');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), command(page, 'OTVOR')]);
    await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect.poll(() => history(page)).toContain('Súbor nie je projekt WebCAD.');
    expect((await state(page)).entities).toHaveLength(1);
  });

  test('autosave: an unsaved drawing is offered after reload; Obnoviť restores it', async ({ page }) => {
    await rectangleWithDimensions(page);
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY)).not.toBeNull();
    await expect.poll(async () => (await state(page)).autosavePending).toBe(false);
    await page.reload();
    await page.waitForFunction(() => window.__webcad !== undefined);
    const banner = page.getByTestId('restore-banner');
    await expect(banner).toContainText('Obnoviť neuložený výkres?');
    await expect(banner).toContainText('objekty: 5');
    expect((await state(page)).entities).toHaveLength(0);
    await banner.getByRole('button', { name: 'Obnoviť' }).click();
    await expect(banner).toBeHidden();
    expect((await state(page)).entities).toHaveLength(5);
    expect((await state(page)).dirty).toBe(true);
  });

  test('autosave: Zahodiť starts empty and clears the record; a saved drawing is not offered', async ({ page }) => {
    await command(page, 'KRUZNICA', '0,0', '5');
    await expect.poll(async () => (await state(page)).autosavePending).toBe(false);
    await page.reload();
    await page.waitForFunction(() => window.__webcad !== undefined);
    await page.getByTestId('restore-banner').getByRole('button', { name: 'Zahodiť' }).click();
    expect(await page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY)).toBeNull();
    // Saved drawing → no offer after reload.
    await command(page, 'KRUZNICA', '0,0', '5');
    await Promise.all([page.waitForEvent('download'), command(page, 'ULOZ')]);
    await page.reload();
    await page.waitForFunction(() => window.__webcad !== undefined);
    await expect(page.getByTestId('prompt')).toHaveText('Príkaz:');
    await expect(page.getByTestId('restore-banner')).toHaveCount(0);
  });

  test('autosave reports a full storage instead of failing silently', async ({ page }) => {
    await page.evaluate(() => {
      Storage.prototype.setItem = function () {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await command(page, 'KRUZNICA', '0,0', '5');
    await expect.poll(() => history(page)).toContain('úložisko prehliadača je plné');
  });
});

test.describe('DXF', () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
    await open(page);
  });

  test('DXFEXPORT downloads R12 with POLYLINE and DIMENSION blocks', async ({ page }) => {
    await rectangleWithDimensions(page);
    await command(page, 'ZOOM', 'R', 'ZAOBLI', 'R', '5', 'P');
    await clickWorld(page, { x: 50, y: 0 });
    await expect.poll(async () => (await state(page)).activeTool).toBeNull();
    const [download] = await Promise.all([page.waitForEvent('download'), command(page, 'DXFOUT')]);
    expect(download.suggestedFilename()).toBe('vykres.dxf');
    const path = (await download.path())!;
    const dxf = readFileSync(path, 'latin1');
    if (process.env.DXF_E2E_OUT) await download.saveAs(process.env.DXF_E2E_OUT);
    expect(dxf).toContain('AC1009');
    expect(dxf).toContain('POLYLINE');
    expect(dxf).not.toContain('LWPOLYLINE');
    expect(dxf).toContain('*D1');
    expect(dxf.match(/\n\s*0\r?\nDIMENSION\r?\n/g)).toHaveLength(3);
    expect(dxf).toContain('12,5');
    expect(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(dxf)).toBe(true);
  });

  test('DXFIMPORT replaces the drawing, summarizes skipped entities and is undoable', async ({ page }) => {
    await command(page, 'KRUZNICA', '0,0', '5');
    const dxf = [
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '0', 'LAYER', '2', 'Obrys', '70', '0', '62', '1',
      '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LWPOLYLINE', '8', 'Obrys', '90', '4', '70', '1', '10', '0', '20', '0', '10', '80', '20', '0',
      '10', '80', '20', '40', '10', '0', '20', '40',
      '0', 'TEXT', '8', '0', '1', 'A', '0', 'TEXT', '8', '0', '1', 'B', '0', 'TEXT', '8', '0', '1', 'C',
      '0', 'HATCH', '8', '0', '0', 'LINE', '8', '0', '10', '1', '20', '1', '11', '1', '21', '1',
      '0', 'VIEWPORT', '8', '0', '67', '1', '0', 'ENDSEC', '0', 'EOF',
    ].join('\r\n');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), command(page, 'DXFIN')]);
    await chooser.setFiles({ name: 'plech.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf) });
    await expect.poll(async () => (await state(page)).entities.map((e) => e.kind)).toEqual(['polyline']);
    const s = await state(page);
    expect(s.layers.map((l) => [l.name, l.color])).toEqual([['0', 7], ['Obrys', 1]]);
    const h = await history(page);
    expect(h).toContain('Importované: plech.dxf (objekty: 1)');
    expect(h).toContain('Preskočené: 3× TEXT, 1× HATCH');
    expect(h).toContain('Vynechané, lebo majú nulový rozmer alebo prázdny text: 1× LINE');
    expect(h).toContain('Vynechané z papierového priestoru (rozvrhnutia): 1× VIEWPORT');
    expect(h).toContain('Entity v súbore: 7 = importované 1 + vynechané 6.');
    await page.keyboard.press('Control+z');
    expect((await state(page)).entities.map((e) => e.kind)).toEqual(['circle']);
  });

  test('DXFIMPORT of a drawing in inches gives millimetres and says so', async ({ page }) => {
    const dxf = [
      '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
      '0', 'CIRCLE', '8', '0', '10', '1', '20', '2', '40', '0.5', '0', 'ENDSEC', '0', 'EOF',
    ].join('\r\n');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), command(page, 'DXFIN')]);
    await chooser.setFiles({ name: 'palce.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf) });
    await expect.poll(async () => (await state(page)).entities).toHaveLength(1);
    expect((await state(page)).entities[0]).toMatchObject({ kind: 'circle', center: { x: 25.4, y: 50.8 }, r: 12.7 });
    expect(await history(page)).toContain('Jednotky výkresu: palce – rozmery sú prepočítané na mm (× 25.4).');
  });

  test('desktop: the save dialog (File System Access API) is used when available', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as unknown as { __saved?: { name: string; text: string } };
      Object.defineProperty(window, 'showSaveFilePicker', {
        configurable: true,
        value: async (o: { suggestedName: string }) => ({
          name: o.suggestedName.replace('vykres', 'moj-dielec'),
          createWritable: async () => ({
            write: async (b: Blob) => {
              w.__saved = { name: o.suggestedName, text: await b.text() };
            },
            close: async () => {},
          }),
        }),
      });
    });
    await command(page, 'KRUZNICA', '0,0', '5', 'ULOZ');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __saved?: { name: string } }).__saved?.name)).toBe(
      'vykres.webcad.json',
    );
    await expect.poll(async () => (await state(page)).fileName).toBe('moj-dielec');
    // The next export suggests the chosen name.
    await command(page, 'DXFOUT');
    await expect.poll(() => history(page)).toContain('Exportované: moj-dielec.dxf');
    expect(await page.evaluate(() => (window as unknown as { __saved?: { name: string } }).__saved?.name)).toBe('moj-dielec.dxf');
  });
});
