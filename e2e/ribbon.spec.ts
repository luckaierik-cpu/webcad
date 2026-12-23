/**
 * Ribbon layout: no button is clipped at 360 / 384 / 412 px, portrait and landscape; every command is
 * reachable (row, "more" popover or ··· menu); the tab follows the entered command; the keypad hides.
 */
import { expect, test, type Page } from '@playwright/test';
import { RIBBON_TABS } from '../src/tools/ribbon';
import { command, open, state, withoutSavePicker } from './helpers';

const WIDTHS = [360, 384, 412];
const HEIGHTS: Record<number, number> = { 360: 800, 384: 832, 412: 915 };

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Every visible button inside `scope` lies fully inside the viewport and is at least 44 px. */
async function expectButtonsInView(page: Page, scope: string, what: string, min = 44): Promise<number> {
  const vp = page.viewportSize()!;
  const boxes: { label: string; box: Box }[] = await page.locator(`${scope} button:visible`).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { label: (el.getAttribute('data-tool') ?? el.getAttribute('data-tab') ?? el.getAttribute('data-ribbon') ?? el.textContent ?? '').trim(), box: { x: r.x, y: r.y, width: r.width, height: r.height } };
    }),
  );
  for (const { label, box } of boxes) {
    const msg = `${what}: "${label}" at ${JSON.stringify(box)} in ${vp.width}×${vp.height}`;
    expect(box.x, msg).toBeGreaterThanOrEqual(-0.5);
    expect(box.y, msg).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width, msg).toBeLessThanOrEqual(vp.width + 0.5);
    expect(box.y + box.height, msg).toBeLessThanOrEqual(vp.height + 0.5);
    expect(box.width, msg).toBeGreaterThanOrEqual(min - 0.5);
    expect(box.height, msg).toBeGreaterThanOrEqual(min - 0.5);
  }
  return boxes.length;
}

for (const w of WIDTHS) {
  for (const landscape of [false, true]) {
    const viewport = landscape ? { width: HEIGHTS[w]!, height: w } : { width: w, height: HEIGHTS[w]! };
    test.describe(`${viewport.width}×${viewport.height} ${landscape ? 'na šírku' : 'na výšku'}`, () => {
      test.use({ viewport });
      test.beforeEach(async ({ page }) => {
        await withoutSavePicker(page);
        await open(page);
      });

      test('no ribbon button is clipped; every tab and every command is reachable', async ({ page }) => {
        const ribbon = page.locator('.ribbon');
        expect(await ribbon.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
        for (const tab of RIBBON_TABS) {
          await page.locator(`.ribbon [data-tab="${tab.id}"]`).tap();
          await expect(page.locator(`.ribbon [data-tab="${tab.id}"]`)).toHaveAttribute('aria-selected', 'true');
          await expectButtonsInView(page, '.ribbon', `tab ${tab.id}`);
          const cut = await page.locator('.ribbon-tab').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
          expect(cut, 'tabs with a clipped label').toEqual([]);
          const more = page.locator('.ribbon [data-ribbon="more"]');
          const shown = await page.locator(`.ribbon-tools [data-tool]:visible`).count();
          let hidden = 0;
          if (await more.isVisible()) {
            await more.tap();
            await expectButtonsInView(page, '.ribbon-more', `tab ${tab.id} more`);
            hidden = await page.locator('.ribbon-more [data-tool]:visible').count();
            await more.tap(); // closes
            await expect(page.locator('.ribbon-more')).toHaveCount(0);
          }
          expect(shown + hidden, `tab ${tab.id}: every command is in the row or behind "more"`).toBe(tab.items.length);
        }
        // Fixed buttons: shown beside the tabs when they fit, otherwise in the ··· menu.
        await page.locator('[data-action="menu"]').tap();
        for (const id of ['undo', 'redo', 'layers', 'zoom-extents']) await expect(page.locator(`[data-menu="${id}"]`)).toBeVisible();
        await expectButtonsInView(page, '.menu', 'menu', 44);
        await page.locator('.backdrop').tap({ position: { x: 5, y: 5 } }); // tap outside closes the menu
        await expect(page.locator('.menu')).toHaveCount(0);
      });

      test('the command row and the status bar are not clipped', async ({ page }) => {
        const vp = page.viewportSize()!;
        for (const sel of ['[data-action="menu"]', '[data-toggle="ortho"]', '[data-toggle="osnap"]', '[data-toggle="keypad"]']) {
          await page.locator(sel).scrollIntoViewIfNeeded();
          const b = (await page.locator(sel).boundingBox())!;
          expect(b.x, sel).toBeGreaterThanOrEqual(-0.5);
          expect(b.x + b.width, sel).toBeLessThanOrEqual(vp.width + 0.5);
          expect(b.y + b.height, sel).toBeLessThanOrEqual(vp.height + 0.5);
        }
      });

      test('a long prompt and long history lines wrap instead of being clipped', async ({ page }) => {
        const input = page.locator('#cmd');
        // An unknown command made of one long word lands in the history.
        await input.fill('X'.repeat(80));
        await input.press('Enter');
        await input.fill('KOTALIN');
        await input.press('Enter');
        const prompt = page.getByTestId('prompt');
        await expect(prompt).toHaveText('Počiatok prvej pomocnej čiary alebo <vybrať objekt>:');
        for (const sel of ['[data-testid="prompt"]', '.history']) {
          const [sw, cw] = await page.locator(sel).evaluate((el) => [el.scrollWidth, el.clientWidth]);
          expect(sw, `${sel} overflows horizontally`).toBeLessThanOrEqual(cw);
        }
        // The prompt shows its whole text: no ellipsis, its box holds every line.
        const [sh, ch, overflow] = await prompt.evaluate((el) => [el.scrollHeight, el.clientHeight, getComputedStyle(el).textOverflow]);
        expect(sh).toBeLessThanOrEqual(ch);
        expect(overflow).not.toBe('ellipsis');
        // The command row stays inside the window.
        const vp = page.viewportSize()!;
        for (const sel of ['#cmd', '[data-key="enter"]']) {
          await page.locator(sel).scrollIntoViewIfNeeded();
          const b = (await page.locator(sel).boundingBox())!;
          expect(b.x + b.width, sel).toBeLessThanOrEqual(vp.width + 0.5);
          expect(b.y + b.height, sel).toBeLessThanOrEqual(vp.height + 0.5);
        }
      });

      test('the CNC panels fit: every control is inside the window and at least 44 px', async ({ page }) => {
        await page.locator('.ribbon [data-tab="cnc"]').tap();
        await page.locator('.ribbon [data-tool="camTools"]').tap();
        const panel = page.getByTestId('cam-panel');
        await panel.locator('[data-action="new-tool"]').tap();
        await panel.locator('[data-action="new-tool"]').tap();
        await panel.locator('[data-action="close-cam"]').tap();
        await command(page, 'KRUZNICA', '0,0', '5', 'DIERY', '10', '', 'VRTANIE', '240', 'DIERY', '10', '', 'VRTANIE', '200');
        for (const id of ['camOperations', 'camTools', 'camSetup']) {
          await page.locator(`.ribbon [data-tool="${id}"]`).tap();
          const controls = panel.locator('button, input, select');
          const n = await controls.count();
          expect(n).toBeGreaterThan(3);
          for (let i = 0; i < n; i++) {
            const el = controls.nth(i);
            await el.scrollIntoViewIfNeeded();
            const b = (await el.boundingBox())!;
            const what = `${id}: ${await el.evaluate((e) => e.outerHTML.slice(0, 120))} ${JSON.stringify(b)}`;
            expect(b.x, what).toBeGreaterThanOrEqual(-0.5);
            expect(b.x + b.width, what).toBeLessThanOrEqual(viewport.width + 0.5);
            expect(b.y + b.height, what).toBeLessThanOrEqual(viewport.height + 0.5);
            expect(b.width, what).toBeGreaterThanOrEqual(43.5);
            expect(b.height, what).toBeGreaterThanOrEqual(43.5);
          }
          const [sw, cw] = await panel.locator('.cam-body').evaluate((el) => [el.scrollWidth, el.clientWidth]);
          expect(sw, `${id} overflows horizontally`).toBeLessThanOrEqual(cw);
        }
      });

      if (landscape) {
        test('the ribbon is a vertical bar on the left edge', async ({ page }) => {
          const r = (await page.locator('.ribbon').boundingBox())!;
          const canvas = (await page.getByTestId('canvas').boundingBox())!;
          expect(r.x).toBeLessThanOrEqual(1);
          expect(r.height).toBeGreaterThan(r.width * 2);
          expect(canvas.x).toBeGreaterThanOrEqual(r.x + r.width - 1);
          expect(canvas.height).toBeGreaterThan(viewport.height - 40);
        });
      } else {
        test('the ribbon is two rows above the canvas: tabs and the buttons of the active tab', async ({ page }) => {
          const r = (await page.locator('.ribbon').boundingBox())!;
          const canvas = (await page.getByTestId('canvas').boundingBox())!;
          expect(r.y).toBeLessThanOrEqual(1);
          expect(r.width).toBeGreaterThanOrEqual(viewport.width - 1);
          expect(r.height).toBeLessThanOrEqual(2 * 44 + 12);
          expect(canvas.y).toBeGreaterThanOrEqual(r.y + r.height - 1);
        });
      }
    });
  }
}

test.describe('behaviour (412×915)', () => {
  test.use({ viewport: { width: 412, height: 915 } });
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
    await open(page);
  });

  test('the tab follows the entered command (alias, Enter-repeat, instant commands)', async ({ page }) => {
    const selected = async () => page.locator('.ribbon [role="tab"][aria-selected="true"]').getAttribute('data-tab');
    expect(await selected()).toBe('draw');
    const cmd = page.locator('#cmd');
    for (const [text, tab] of [
      ['ZAOBLI', 'modify'],
      ['KOTALIN', 'dim'],
      ['DXFEXPORT', 'file'],
      ['MIERKA', 'modify'],
      ['POLE', 'modify'],
      ['SPOJ', 'modify'],
      ['UPRAVTEXT', 'modify'],
      ['KRUZNICA', 'draw'],
      ['KONTURA', 'modify'],
      ['KRUZNICA', 'draw'],
      ['DIERY', 'modify'],
      ['KRUZNICA', 'draw'],
      ['KONTROLA', 'modify'],
      ['TEXT', 'draw'],
      ['KRUZNICA', 'draw'],
      ['ODSAD', 'modify'],
      ['POLOTOVAR', 'cnc'],
      ['KRUZNICA', 'draw'],
      ['NASTROJE', 'cnc'],
    ] as const) {
      await page.locator('[data-key="esc"]').tap();
      await cmd.fill(text);
      await cmd.press('Enter');
      await expect.poll(selected, text).toBe(tab);
    }
    // A command typed over an open panel closes the panel and brings the keypad back.
    await cmd.fill('KRUZNICA');
    await cmd.press('Enter');
    await expect(page.getByTestId('cam-panel')).toHaveCount(0);
    // A manual tab choice sticks until the next command.
    await page.locator('[data-key="esc"]').tap();
    await page.locator('.ribbon [data-tab="file"]').tap();
    expect(await selected()).toBe('file');
    // A tool started from the ribbon keeps its own tab.
    await page.locator('.ribbon [data-tab="draw"]').tap();
    await page.locator('.ribbon [data-tool="rect"]').tap();
    expect(await selected()).toBe('draw');
    expect((await state(page)).activeTool).toBe('rect');
  });

  test('the keypad can be hidden and the canvas grows', async ({ page }) => {
    const before = (await page.getByTestId('canvas').boundingBox())!;
    await expect(page.getByTestId('keypad')).toBeVisible();
    await page.locator('[data-toggle="keypad"]').tap();
    await expect(page.getByTestId('keypad')).toHaveCount(0);
    const after = (await page.getByTestId('canvas').boundingBox())!;
    expect(after.height).toBeGreaterThan(before.height + 150);
    // Esc and Enter stay on screen without the keypad.
    for (const a of ['esc', 'enter']) {
      const b = (await page.locator(`[data-action="${a}"]`).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width).toBeLessThanOrEqual(412.5);
    }
    await page.locator('[data-toggle="keypad"]').tap();
    await expect(page.getByTestId('keypad')).toBeVisible();
  });

  test('layout follows the window size, not fixed numbers (resize)', async ({ page }) => {
    const shownAt = async (w: number, h: number) => {
      await page.setViewportSize({ width: w, height: h });
      await page.locator('.ribbon [data-tab="modify"]').tap();
      return page.locator('.ribbon-tools [data-tool]:visible').count();
    };
    expect(await shownAt(412, 915)).toBe(8);
    expect(await shownAt(360, 800)).toBe(7);
    const all = RIBBON_TABS.find((t) => t.id === 'modify')!.items.length;
    expect(await shownAt(44 * all + 10, 900)).toBe(all);
    // Rotating switches to the vertical bar and back.
    await page.setViewportSize({ width: 800, height: 360 });
    expect(((await page.locator('.ribbon').boundingBox())!).width).toBeLessThan(140);
    await page.setViewportSize({ width: 360, height: 800 });
    expect(((await page.locator('.ribbon').boundingBox())!).width).toBeGreaterThan(300);
  });
});
