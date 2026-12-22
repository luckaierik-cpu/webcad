import { describe, expect, it } from 'vitest';
import { TAU, degToRad } from './angle';
import { isFullTurn, polarArrayAngles, rectangularArrayOffsets } from './array';
import { vec } from './vec';

describe('rectangularArrayOffsets', () => {
  it('lists every cell except the original, row by row', () => {
    expect(rectangularArrayOffsets(2, 3, 10, 20)).toEqual([
      vec(20, 0),
      vec(40, 0),
      vec(0, 10),
      vec(20, 10),
      vec(40, 10),
    ]);
  });
  it('negative spacing goes down / left', () => {
    expect(rectangularArrayOffsets(2, 1, -5, 0)).toEqual([vec(0, -5)]);
    expect(rectangularArrayOffsets(1, 2, 0, -5)).toEqual([vec(-5, 0)]);
  });
  it('one row and one column give no copies', () => {
    expect(rectangularArrayOffsets(1, 1, 10, 10)).toEqual([]);
  });
  it('rejects counts below 1, fractions and non-finite numbers', () => {
    for (const n of [0, -2, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(rectangularArrayOffsets(n, 2, 1, 1)).toBeNull();
      expect(rectangularArrayOffsets(2, n, 1, 1)).toBeNull();
    }
  });
  it('rejects zero spacing where it is used (copies would coincide), ignores it for a single row / column', () => {
    expect(rectangularArrayOffsets(2, 1, 0, 5)).toBeNull();
    expect(rectangularArrayOffsets(1, 2, 5, 0)).toBeNull();
    expect(rectangularArrayOffsets(1, 2, 0, 5)).toEqual([vec(5, 0)]);
    expect(rectangularArrayOffsets(2, 2, Number.NaN, 5)).toBeNull();
  });
});

describe('polarArrayAngles', () => {
  const close = (a: readonly number[] | null, deg: number[]) => {
    expect(a).toHaveLength(deg.length);
    deg.forEach((d, i) => expect(a![i]).toBeCloseTo(degToRad(d), 12));
  };
  it('full turn: items evenly spaced, the last one does not cover the original', () => {
    close(polarArrayAngles(4, TAU), [90, 180, 270]);
    close(polarArrayAngles(4, -TAU), [-90, -180, -270]);
    close(polarArrayAngles(2, degToRad(360)), [180]);
  });
  it('partial angle: the last item lies at the fill angle', () => {
    close(polarArrayAngles(3, degToRad(90)), [45, 90]);
    close(polarArrayAngles(3, degToRad(-90)), [-45, -90]);
  });
  it('count 1 gives no copies', () => {
    expect(polarArrayAngles(1, TAU)).toEqual([]);
    expect(polarArrayAngles(1, 1)).toEqual([]);
  });
  it('rejects invalid counts, zero angle, more than a full turn and non-finite angles', () => {
    for (const n of [0, -1, 2.5, Number.NaN]) expect(polarArrayAngles(n, TAU)).toBeNull();
    for (const a of [0, degToRad(361), degToRad(-400), Number.NaN]) expect(polarArrayAngles(3, a)).toBeNull();
  });
});

describe('isFullTurn', () => {
  it('accepts ±360° with rounding noise only', () => {
    expect(isFullTurn(TAU)).toBe(true);
    expect(isFullTurn(-degToRad(360))).toBe(true);
    expect(isFullTurn(degToRad(359.99))).toBe(false);
    expect(isFullTurn(0)).toBe(false);
  });
});
