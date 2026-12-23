import { describe, expect, it } from 'vitest';
import { CYCLE_PARAMS, DRILL_CYCLES } from '../model/cam';
import { cycleFields, paramProblem, usesFeed } from './cycles';

const names = (cycle: (typeof DRILL_CYCLES)[number], version: number | null) => cycleFields(cycle, version).map((f) => f.q).join(' ');

describe('cycle parameters (order of the manual 34059x-18)', () => {
  it('current software', () => {
    expect(names(240, 18)).toBe('Q200 Q343 Q201 Q344 Q206 Q211 Q203 Q204 Q342 Q253');
    expect(names(200, 18)).toBe('Q200 Q201 Q206 Q202 Q210 Q203 Q204 Q211 Q395');
    expect(names(201, 18)).toBe('Q200 Q201 Q206 Q211 Q208 Q203 Q204');
    expect(names(207, 18)).toBe('Q200 Q201 Q239 Q203 Q204');
  });
  it('older software does not know the later parameters', () => {
    expect(names(240, 11)).toBe('Q200 Q343 Q201 Q344 Q206 Q211 Q203 Q204');
    expect(names(240, 16)).toBe(names(240, 18));
    expect(names(200, 3)).toBe('Q200 Q201 Q206 Q202 Q210 Q203 Q204 Q211');
    expect(names(200, 4)).toBe(names(200, 18));
    for (const c of [201, 207] as const) expect(names(c, 1)).toBe(names(c, 18));
  });
  it('shows every parameter until the version is known', () => {
    for (const c of DRILL_CYCLES) expect(names(c, null)).toBe(names(c, 18));
  });
  it('only tapping has no feed rate', () => {
    expect(DRILL_CYCLES.filter((c) => !usesFeed(c))).toEqual([207]);
  });
});

describe('paramProblem', () => {
  it('refuses a depth that is not negative: the control would move below the surface at rapid traverse', () => {
    expect([-20, -0.001, 0, 20].map((v) => paramProblem('Q201', v))).toEqual([null, null, 'negative', 'negative']);
  });
  it.each([
    ['Q200', [2, 0, -2], [null, 'positive', 'positive']],
    ['Q202', [5, 0], [null, 'positive']],
    ['Q204', [50, 0, -1], [null, null, 'notNegative']],
    ['Q208', [99999, 0, -1], [null, null, 'notNegative']],
    ['Q211', [0, 3600, 3601, -1], [null, null, 'dwell', 'dwell']],
    ['Q239', [1.75, -1.75, 0, 100], [null, null, 'pitch', 'pitch']],
    ['Q395', [0, 1, 0.5, 2], [null, null, 'depthReference', 'depthReference']],
    ['Q203', [0, -10, 10], [null, null, null]],
  ] as const)('%s', (q, values, problems) => {
    expect(values.map((v) => paramProblem(q, v))).toEqual(problems);
  });
  it('no parameter may exceed the range of the control', () => {
    for (const q of CYCLE_PARAMS) expect(paramProblem(q, -100000), q).toBe('range');
  });
});
