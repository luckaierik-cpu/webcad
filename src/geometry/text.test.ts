import { describe, expect, it } from 'vitest';
import { bboxOfShape } from './bbox';
import { distanceToShape } from './closest';
import { primitivesOf } from './primitives';
import { shapeCrossesRect, shapeInsideRect } from './rect';
import { isCurve, textShape, type TextShape } from './shapes';
import { isInsideText, textCorners, textLength } from './text';
import { mirrorShape, rotateShape, scaleShape, translateShape } from './transform';
import { vec, type Vec2 } from './vec';

const near = (a: Vec2, b: Vec2) => {
  expect(a.x).toBeCloseTo(b.x, 9);
  expect(a.y).toBeCloseTo(b.y, 9);
};
const t = textShape(vec(10, 20), 5, 0, 'Diel A');
const W = textLength('Diel A', 5);

describe('text size', () => {
  it('grows with the height and the number of characters; narrow letters are narrower', () => {
    expect(textLength('Diel A', 10)).toBeCloseTo(2 * W, 9);
    expect(textLength('', 5)).toBe(0);
    expect(textLength('iii', 5)).toBeLessThan(textLength('MMM', 5));
  });
  it('letters with diacritics are as wide as the base letters, composed or decomposed', () => {
    expect(textLength('čšž', 5)).toBeCloseTo(textLength('csz', 5), 9);
    expect(textLength('č'.normalize('NFD'), 5)).toBeCloseTo(textLength('č', 5), 9);
  });
  it('characters outside the table have a width too', () => {
    expect(textLength('漢', 5)).toBeGreaterThan(0);
  });
  it('corners start at the insertion point and follow the angle', () => {
    const c = textCorners(t);
    near(c[0]!, vec(10, 20));
    near(c[1]!, vec(10 + W, 20));
    near(c[2]!, vec(10 + W, 25));
    near(c[3]!, vec(10, 25));
    const v = textCorners({ ...t, angle: Math.PI / 2 });
    near(v[1]!, vec(10, 20 + W));
    near(v[2]!, vec(5, 20 + W));
  });
});

describe('text as a shape', () => {
  it('is not a curve; bounding box and outline come from the text box', () => {
    expect(isCurve(t)).toBe(false);
    const b = bboxOfShape(t);
    expect([b.minX, b.minY, b.maxY]).toEqual([10, 20, 25]);
    expect(b.maxX).toBeCloseTo(10 + W, 9);
    expect(primitivesOf(t)).toHaveLength(4);
  });
  it('distance is 0 inside the box, otherwise to the outline', () => {
    expect(isInsideText(t, vec(12, 22))).toBe(true);
    expect(isInsideText(t, vec(9, 22))).toBe(false);
    expect(distanceToShape(vec(12, 22), t)).toBe(0);
    expect(distanceToShape(vec(7, 22), t)).toBeCloseTo(3, 9);
    expect(isInsideText({ ...t, angle: Math.PI / 2 }, vec(7, 22))).toBe(true);
  });
  it('window needs the whole text, crossing takes any part, also a window inside the text box', () => {
    const r = (minX: number, minY: number, maxX: number, maxY: number) => ({ minX, minY, maxX, maxY });
    expect(shapeInsideRect(t, r(0, 0, 100, 100))).toBe(true);
    expect(shapeInsideRect(t, r(0, 0, 12, 100))).toBe(false);
    expect(shapeCrossesRect(t, r(0, 0, 12, 100))).toBe(true);
    expect(shapeCrossesRect(t, r(12, 21, 13, 22))).toBe(true);
    expect(shapeCrossesRect(t, r(0, 0, 5, 5))).toBe(false);
  });
});

describe('text transformations', () => {
  it('translate, rotate (across 0/2π), scale', () => {
    expect(translateShape(t, vec(1, 2))).toEqual({ ...t, pos: vec(11, 22) });
    const r = rotateShape({ ...t, angle: 1.5 * Math.PI }, vec(0, 0), Math.PI) as TextShape;
    near(r.pos, vec(-10, -20));
    expect(r.angle).toBeCloseTo(Math.PI / 2, 9);
    expect(r).toMatchObject({ height: 5, value: 'Diel A' });
    expect(scaleShape(t, vec(0, 0), 2)).toEqual({ ...t, pos: vec(20, 40), height: 10 });
    expect(scaleShape(t, vec(0, 0), 0)).toBeNull();
  });

  /** The mirrored text fills exactly the mirrored box and reads normally. */
  const expectMirrored = (s: TextShape, a: Vec2, b: Vec2, angle: number) => {
    const m = mirrorShape(s, a, b) as TextShape;
    expect(m).toMatchObject({ kind: 'text', height: s.height, value: s.value });
    expect(Math.cos(m.angle - angle)).toBeCloseTo(1, 9);
    const line = { x: b.x - a.x, y: b.y - a.y };
    const L2 = line.x ** 2 + line.y ** 2;
    const want = textCorners(s).map((p) => {
      const k = ((p.x - a.x) * line.x + (p.y - a.y) * line.y) / L2;
      return vec(2 * (a.x + k * line.x) - p.x, 2 * (a.y + k * line.y) - p.y);
    });
    for (const c of textCorners(m)) {
      expect(Math.min(...want.map((w) => Math.hypot(w.x - c.x, w.y - c.y)))).toBeLessThan(1e-9);
    }
  };
  it('mirror keeps the text readable', () => {
    expectMirrored(t, vec(0, 0), vec(0, 1), 0); // vertical axis
    expectMirrored(t, vec(0, 0), vec(1, 0), 0); // horizontal axis
    expectMirrored(t, vec(0, 0), vec(1, 1), Math.PI / 2); // diagonal: horizontal → vertical, bottom to top
    expectMirrored({ ...t, angle: Math.PI / 6 }, vec(3, 0), vec(3, 9), -Math.PI / 6);
    expect(mirrorShape(t, vec(1, 1), vec(1, 1))).toBeNull();
  });
  it('mirroring twice returns the original', () => {
    const back = mirrorShape(mirrorShape(t, vec(0, 0), vec(2, 5))!, vec(0, 0), vec(2, 5)) as TextShape;
    near(back.pos, t.pos);
    expect(Math.cos(back.angle)).toBeCloseTo(1, 9);
  });
});
