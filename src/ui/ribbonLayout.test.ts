import { describe, expect, it } from 'vitest';
import { MORE_BUTTON_PX, MORE_PAD_PX, moreColumns, planRibbon } from './ribbonLayout';

describe('planRibbon (horizontal: size = window width)', () => {
  it.each([
    // width, fixed shown, tools shown / hidden for a 9-tool tab
    [412, 3, 9, 0],
    [384, 3, 7, 2],
    [360, 2, 7, 2],
    [320, 1, 6, 3],
    [1280, 4, 9, 0],
  ])('width %d px', (w, fixed, shown, hidden) => {
    const p = planRibbon(w, false, 5, 4, 9);
    expect([p.fixedShown, p.toolsShown, p.toolsHidden]).toEqual([fixed, shown, hidden]);
  });
  it('short tabs always fit', () => {
    expect(planRibbon(360, false, 5, 4, 5)).toMatchObject({ toolsShown: 5, toolsHidden: 0 });
  });
  it('never shows more buttons than fit at 44 px', () => {
    for (let w = 200; w <= 700; w += 7) {
      const p = planRibbon(w, false, 5, 4, 9);
      expect(p.toolsShown * 44 + (p.toolsHidden ? 44 : 0)).toBeLessThanOrEqual(Math.max(w - 4, 44));
      expect(5 * 48 + p.fixedShown * 44).toBeLessThanOrEqual(Math.max(w - 4, 5 * 48));
    }
  });
});

describe('planRibbon (vertical: size = window height)', () => {
  it.each([
    [360, 3, 7, 2],
    [412, 4, 9, 0],
    [300, 1, 5, 4],
  ])('height %d px', (h, fixed, shown, hidden) => {
    const p = planRibbon(h, true, 5, 4, 9);
    expect([p.fixedShown, p.toolsShown, p.toolsHidden]).toEqual([fixed, shown, hidden]);
  });
});

describe('moreColumns (popover beside the vertical ribbon)', () => {
  it.each([
    [360, 1, 1],
    [360, 6, 1],
    [360, 7, 2],
    [360, 13, 3],
    [40, 3, 3], // not even one button fits: one row
  ])('height %d px, %d buttons: %d columns', (h, count, columns) => {
    expect(moreColumns(h, count)).toBe(columns);
  });

  it('never makes the popover taller than the ribbon', () => {
    for (let h = 120; h < 600; h += 7) {
      for (let n = 1; n < 30; n++) expect(Math.ceil(n / moreColumns(h, n)) * MORE_BUTTON_PX + MORE_PAD_PX).toBeLessThanOrEqual(h);
    }
  });
});
