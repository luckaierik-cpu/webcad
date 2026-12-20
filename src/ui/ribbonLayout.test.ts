import { describe, expect, it } from 'vitest';
import { planRibbon } from './ribbonLayout';

describe('planRibbon (horizontal: size = window width)', () => {
  it.each([
    // width, fixed shown, tools shown / hidden for a 9-tool tab
    [412, 4, 9, 0],
    [384, 3, 7, 2],
    [360, 3, 7, 2],
    [320, 2, 6, 3],
    [1280, 4, 9, 0],
  ])('width %d px', (w, fixed, shown, hidden) => {
    const p = planRibbon(w, false, 4, 4, 9);
    expect([p.fixedShown, p.toolsShown, p.toolsHidden]).toEqual([fixed, shown, hidden]);
  });
  it('short tabs always fit', () => {
    expect(planRibbon(360, false, 4, 4, 5)).toMatchObject({ toolsShown: 5, toolsHidden: 0 });
  });
  it('never shows more buttons than fit at 44 px', () => {
    for (let w = 200; w <= 700; w += 7) {
      const p = planRibbon(w, false, 4, 4, 9);
      expect(p.toolsShown * 44 + (p.toolsHidden ? 44 : 0)).toBeLessThanOrEqual(Math.max(w - 4, 44));
      expect(4 * 52 + p.fixedShown * 44).toBeLessThanOrEqual(Math.max(w - 4, 4 * 52));
    }
  });
});

describe('planRibbon (vertical: size = window height)', () => {
  it.each([
    [360, 4, 7, 2],
    [412, 4, 9, 0],
    [300, 2, 5, 4],
  ])('height %d px', (h, fixed, shown, hidden) => {
    const p = planRibbon(h, true, 4, 4, 9);
    expect([p.fixedShown, p.toolsShown, p.toolsHidden]).toEqual([fixed, shown, hidden]);
  });
});
