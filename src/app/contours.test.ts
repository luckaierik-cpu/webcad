import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeContours, findContours } from '../geometry/contour';
import { isCurve } from '../geometry/shapes';
import { parseProject } from '../io/project';

const sample = readFileSync(new URL('./samples/ukazkovy-dielec.webcad.json', import.meta.url), 'utf8');

/** Entities of the bundled sample part. */
export function sampleEntities() {
  const r = parseProject(sample);
  if (!r.ok) throw new Error('sample');
  return r.data.snapshot.entities;
}

describe('contours of the sample part', () => {
  it('1 outline, 4× Ø12, Ø40 and the slot; dimensions are ignored', () => {
    const curves = sampleEntities().filter(isCurve);
    const { contours, open, branches } = findContours(curves);
    expect([open.length, branches.length]).toEqual([0, 0]);
    const info = analyzeContours(contours.map((c) => c.shape));
    const found = contours.map((c, i) => {
      const what = c.shape.kind === 'circle' ? `Ø${c.shape.r * 2}` : `${c.shape.vertices.length} segments`;
      return `${info[i]!.role} ${what} ${info[i]!.area.toFixed(3)}`;
    });
    expect(found.sort()).toEqual([
      'outline 8 segments 19914.159',
      'pocket 4 segments 678.540', // 60 × 10 + a circle Ø10
      ...new Array<string>(4).fill('pocket Ø12 113.097'),
      'pocket Ø40 1256.637',
    ]);
  });
});
