import { describe, expect, it } from 'vitest';
import { bboxOfShape } from './bbox';
import { distanceToShape } from './closest';
import {
  autoLinearRotation,
  curvePointTowards,
  diameterDimension,
  dimensionGeometry,
  dimensionText,
  dimensionValue,
  DIM_STYLE,
  formatDimNumber,
  SCREEN_DIM_PX,
  screenDimStyle,
  radiusDimension,
  readableAngle,
  textBox,
} from './dimension';
import { primitivesOf } from './primitives';
import { shapeCrossesRect, shapeInsideRect } from './rect';
import { arcShape, circleShape, dimensionShape } from './shapes';
import { expectPoint } from './testutil';
import { mirrorShape, rotateShape, translateShape } from './transform';
import { vec } from './vec';

const H = Math.PI / 2;
const TEXT_OFFSET = DIM_STYLE.textGap + DIM_STYLE.textHeight / 2;

describe('formatDimNumber (STN: decimal comma, max 2 decimals, no trailing zeros)', () => {
  it.each([
    [12.5, '12,5'],
    [10, '10'],
    [100, '100'],
    [3.14159, '3,14'],
    [2.999, '3'],
    [0.005, '0,01'],
    [1234.5, '1234,5'],
    [0, '0'],
    [-0.001, '0'],
    [0.1 + 0.2, '0,3'],
  ])('%f → %s', (v, s) => expect(formatDimNumber(v)).toBe(s));
});

describe('readableAngle', () => {
  it('keeps right-pointing and upward directions', () => {
    expect(readableAngle(0)).toBe(0);
    expect(readableAngle(H)).toBeCloseTo(H, 12);
    expect(readableAngle(-Math.PI / 4)).toBeCloseTo((7 * Math.PI) / 4, 12);
  });
  it('flips left-pointing and downward directions', () => {
    expect(readableAngle(Math.PI)).toBeCloseTo(0, 12);
    expect(readableAngle(3 * H)).toBeCloseTo(H, 12);
    expect(readableAngle((3 * Math.PI) / 4)).toBeCloseTo((7 * Math.PI) / 4, 12);
  });
  it('treats rounding noise around vertical as vertical (through 2π as well)', () => {
    expect(readableAngle(H + 1e-15)).toBeCloseTo(H, 12);
    expect(readableAngle(3 * H + 1e-15)).toBeCloseTo(H, 12);
    expect(readableAngle(2 * Math.PI - 1e-15)).toBeCloseTo(2 * Math.PI, 12);
  });
});

describe('linear dimension', () => {
  it('horizontal below a 100 mm edge', () => {
    const d = dimensionShape('linear', vec(0, 0), vec(100, 0), vec(50, -10), 0);
    expect(dimensionValue(d)).toBe(100);
    expect(dimensionText(d)).toBe('100');
    const g = dimensionGeometry(d);
    expect(g.lines).toHaveLength(3);
    expectPoint(g.lines[0]!.p1, 0, -DIM_STYLE.extOffset);
    expectPoint(g.lines[0]!.p2, 0, -10 - DIM_STYLE.extBeyond);
    expectPoint(g.lines[1]!.p1, 100, -DIM_STYLE.extOffset);
    expectPoint(g.lines[2]!.p1, 0, -10);
    expectPoint(g.lines[2]!.p2, 100, -10);
    // Arrows inside, tips on the extension lines, pointing outwards.
    expectPoint(g.arrows[0]![0], 0, -10);
    expect(g.arrows[0]![1]!.x).toBeCloseTo(DIM_STYLE.arrowSize, 12);
    expectPoint(g.arrows[1]![0], 100, -10);
    expect(g.arrows[1]![1]!.x).toBeCloseTo(100 - DIM_STYLE.arrowSize, 12);
    expectPoint(g.text.pos, 50, -10 + TEXT_OFFSET);
    expect(g.text.angle).toBe(0);
    expect(g.text.height).toBe(2.5);
  });

  it('vertical: text reads bottom to top, left of the dimension line', () => {
    const d = dimensionShape('linear', vec(100, 0), vec(100, 50), vec(110, 25), H);
    expect(dimensionValue(d)).toBeCloseTo(50, 12);
    const g = dimensionGeometry(d);
    expect(g.text.angle).toBeCloseTo(H, 12);
    expectPoint(g.text.pos, 110 - TEXT_OFFSET, 25);
  });

  it('measures only the projection on the dimension direction', () => {
    expect(dimensionValue(dimensionShape('linear', vec(0, 0), vec(30, 40), vec(0, -5), 0))).toBeCloseTo(30, 12);
    expect(dimensionValue(dimensionShape('linear', vec(0, 0), vec(30, 40), vec(-5, 0), H))).toBeCloseTo(40, 12);
  });

  it('puts arrows outside when they do not fit', () => {
    const d = dimensionShape('linear', vec(0, 0), vec(3, 0), vec(1.5, -5), 0);
    const g = dimensionGeometry(d);
    const dimLine = g.lines[g.lines.length - 1]!;
    expectPoint(dimLine.p1, -2 * DIM_STYLE.arrowSize, -5);
    expectPoint(dimLine.p2, 3 + 2 * DIM_STYLE.arrowSize, -5);
    expectPoint(g.arrows[0]![0], 0, -5);
    expect(g.arrows[0]![1]!.x).toBeCloseTo(-DIM_STYLE.arrowSize, 12);
    expect(g.arrows[1]![1]!.x).toBeCloseTo(3 + DIM_STYLE.arrowSize, 12);
  });

  it('zero length does not crash', () => {
    const d = dimensionShape('linear', vec(5, 5), vec(5, 5), vec(5, 0), 0);
    expect(dimensionText(d)).toBe('0');
    expect(dimensionGeometry(d).arrows).toHaveLength(2);
  });

  it('omits extension lines of points lying on the dimension line', () => {
    const d = dimensionShape('linear', vec(0, 0), vec(20, 0), vec(10, 0), 0);
    expect(dimensionGeometry(d).lines).toHaveLength(1);
  });
});

describe('aligned dimension', () => {
  it('is parallel to the measured points', () => {
    const d = dimensionShape('aligned', vec(0, 0), vec(30, 40), vec(-8, 6));
    expect(dimensionText(d)).toBe('50');
    const g = dimensionGeometry(d);
    const dl = g.lines[2]!;
    expectPoint(dl.p1, -8, 6);
    expectPoint(dl.p2, 22, 46);
    expect(g.text.angle).toBeCloseTo(Math.atan2(40, 30), 12);
  });
  it('keeps text readable when measured right to left', () => {
    const d = dimensionShape('aligned', vec(30, 40), vec(0, 0), vec(-8, 6));
    expect(dimensionGeometry(d).text.angle).toBeCloseTo(Math.atan2(40, 30), 12);
  });
});

describe('radius and diameter', () => {
  const c = circleShape(vec(0, 0), 10);

  it('radius with text inside: line from the center, arrow points outwards', () => {
    const d = radiusDimension(c, vec(3, 0));
    expect(dimensionText(d)).toBe('R10');
    const g = dimensionGeometry(d);
    expectPoint(g.lines[0]!.p1, 0, 0);
    expectPoint(g.lines[0]!.p2, 10, 0);
    expectPoint(g.arrows[0]![0], 10, 0);
    expect(g.arrows[0]![1]!.x).toBeCloseTo(10 - DIM_STYLE.arrowSize, 12);
    expectPoint(g.text.pos, 3, TEXT_OFFSET);
  });

  it('radius with text outside: line from the curve to beyond the text, arrow points inwards', () => {
    const g = dimensionGeometry(radiusDimension(c, vec(20, 0)));
    const w = 3 * 0.7 * DIM_STYLE.textHeight;
    expectPoint(g.lines[0]!.p1, 10, 0);
    expectPoint(g.lines[0]!.p2, 20 + w / 2, 0);
    expect(g.arrows[0]![1]!.x).toBeCloseTo(10 + DIM_STYLE.arrowSize, 12);
  });

  it('radius text location at the center defaults to angle 0', () => {
    const d = radiusDimension(c, vec(0, 0));
    expectPoint(d.p2, 10, 0);
    expect(dimensionGeometry(d).lines).toHaveLength(1);
  });

  it('radius pointing down keeps text readable', () => {
    expect(dimensionGeometry(radiusDimension(c, vec(0, -20))).text.angle).toBeCloseTo(H, 12);
  });

  it('arc radius point is clamped to the nearer arc end', () => {
    const a = arcShape(vec(0, 0), 5, 0, H);
    expectPoint(curvePointTowards(a, vec(-10, -1)), 0, 5);
    expectPoint(curvePointTowards(a, vec(1, -10)), 5, 0);
    expectPoint(curvePointTowards(a, vec(10, 10)), 5 * Math.SQRT1_2, 5 * Math.SQRT1_2);
  });

  it('diameter with text inside', () => {
    const d = diameterDimension(c, vec(0, 0));
    expect(dimensionText(d)).toBe('Ø20');
    const g = dimensionGeometry(d);
    expectPoint(g.lines[0]!.p1, -10, 0);
    expectPoint(g.lines[0]!.p2, 10, 0);
    expectPoint(g.arrows[0]![0], -10, 0);
    expectPoint(g.arrows[1]![0], 10, 0);
  });

  it('diameter with text outside extends the line beyond the circle', () => {
    const g = dimensionGeometry(diameterDimension(c, vec(30, 0)));
    const w = 3 * 0.7 * DIM_STYLE.textHeight;
    expectPoint(g.lines[0]!.p1, -10, 0);
    expectPoint(g.lines[0]!.p2, 30 + w / 2, 0);
  });

  it('diameter of an arc uses the full circle', () => {
    const d = diameterDimension(arcShape(vec(0, 0), 4, 0, Math.PI), vec(0, 10));
    expect(dimensionValue(d)).toBeCloseTo(8, 12);
  });
});

describe('autoLinearRotation', () => {
  const a = vec(0, 0);
  const b = vec(100, 50);
  it('below or above → horizontal, beside → vertical', () => {
    expect(autoLinearRotation(a, b, vec(50, -10))).toBe(0);
    expect(autoLinearRotation(a, b, vec(50, 70))).toBe(0);
    expect(autoLinearRotation(a, b, vec(110, 25))).toBe(H);
    expect(autoLinearRotation(a, b, vec(-5, 25))).toBe(H);
  });
  it('inside the box measures the larger extent', () => {
    expect(autoLinearRotation(a, b, vec(50, 25))).toBe(0);
    expect(autoLinearRotation(vec(0, 0), vec(10, 50), vec(5, 25))).toBe(H);
  });
});

describe('dimension extents, picking and transforms', () => {
  const d = dimensionShape('linear', vec(0, 0), vec(100, 0), vec(50, -10), 0);

  it('bbox contains the text', () => {
    // Dimension line above the measured points: the text is the topmost part.
    const up = dimensionShape('linear', vec(0, 0), vec(100, 0), vec(50, 10), 0);
    const b = bboxOfShape(up);
    const top = Math.max(...textBox(dimensionGeometry(up).text).map((p) => p.y));
    expect(top).toBeGreaterThan(10 + DIM_STYLE.extBeyond);
    expect(b.maxY).toBeCloseTo(top, 12);
    expect(bboxOfShape(d).minY).toBeCloseTo(-10 - DIM_STYLE.extBeyond, 12);
  });

  it('picks on lines and on the text', () => {
    expect(primitivesOf(d)).toHaveLength(3 + 4);
    expect(distanceToShape(vec(50, -10), d)).toBeCloseTo(0, 12);
    expect(distanceToShape(dimensionGeometry(d).text.pos, d)).toBeLessThanOrEqual(DIM_STYLE.textHeight / 2 + 1e-9);
  });

  it('window and crossing selection', () => {
    expect(shapeInsideRect(d, { minX: -5, minY: -15, maxX: 105, maxY: 0 })).toBe(true);
    expect(shapeInsideRect(d, { minX: -5, minY: -15, maxX: 60, maxY: 0 })).toBe(false);
    // A small rectangle over the text crosses the text outline.
    expect(shapeCrossesRect(d, { minX: 49, minY: -8.5, maxX: 60, maxY: -7.5 })).toBe(true);
  });

  it('translate, rotate and mirror keep the measured value', () => {
    const t = translateShape(d, vec(5, 5));
    expect(t.kind).toBe('dimension');
    if (t.kind !== 'dimension') return;
    expectPoint(t.loc, 55, -5);
    const r = rotateShape(d, vec(0, 0), H);
    if (r.kind !== 'dimension') throw new Error('kind');
    expect(r.rotation).toBeCloseTo(H, 12);
    expect(dimensionValue(r)).toBeCloseTo(100, 9);
    const m = mirrorShape(d, vec(0, 0), vec(0, 1));
    if (!m || m.kind !== 'dimension') throw new Error('kind');
    expectPoint(m.p2, -100, 0);
    expect(dimensionValue(m)).toBeCloseTo(100, 9);
    expect(dimensionGeometry(m).text.angle).toBeCloseTo(0, 9);
  });

  it('mirror with a degenerate axis returns null', () => {
    expect(mirrorShape(d, vec(1, 1), vec(1, 1))).toBeNull();
  });
});

describe('screen-sized dimension style (text and arrows keep their px size at every zoom)', () => {
  const dims = [
    dimensionShape('linear', vec(0, 0), vec(160, 0), vec(80, -10), 0),
    dimensionShape('linear', vec(0, 0), vec(0, 60.5), vec(-10, 30), H),
    dimensionShape('radius', vec(0, 0), vec(10, 0), vec(25, 5)),
    dimensionShape('diameter', vec(-20, 0), vec(20, 0), vec(30, 8)),
  ];
  it.each([0.2, 1, 1.5, 8, 60])('scale %s px/mm: text height and arrow length are constant in px', (scale) => {
    const st = screenDimStyle(scale);
    for (const d of dims) {
      const g = dimensionGeometry(d, st);
      expect(g.text.height * scale).toBeCloseTo(SCREEN_DIM_PX.textHeight, 9);
      for (const [tip, base1] of g.arrows) {
        expect(Math.hypot(base1!.x - tip!.x, base1!.y - tip!.y) * scale).toBeGreaterThan(SCREEN_DIM_PX.arrowSize * 0.98);
      }
      // The value does not depend on the style.
      expect(g.text.value).toBe(dimensionText(d));
    }
  });
  it('the default (DXF) style stays in mm', () => {
    expect(dimensionGeometry(dims[0]!).text.height).toBe(DIM_STYLE.textHeight);
  });
  it('text keeps decimal comma and R / Ø prefixes', () => {
    expect(dimensionGeometry(dims[1]!, screenDimStyle(2)).text.value).toBe('60,5');
    expect(dimensionGeometry(dims[2]!, screenDimStyle(2)).text.value).toBe('R10');
    expect(dimensionGeometry(dims[3]!, screenDimStyle(2)).text.value).toBe('Ø40');
  });
  it('arrows go outside when the span is shorter than two arrows, in px terms', () => {
    const d = dimensionShape('linear', vec(0, 0), vec(10, 0), vec(5, -4), 0);
    // 10 mm at 1 px/mm = 10 px < 2 × 9 px: outside arrows point at the extension lines (tip x outside 0..10 inward).
    const outside = dimensionGeometry(d, screenDimStyle(1));
    const inside = dimensionGeometry(d, screenDimStyle(10));
    expect(outside.arrows[0]![1]!.x).toBeLessThan(outside.arrows[0]![0]!.x); // base left of tip: pointing right-to-left outwards
    expect(inside.arrows[0]![1]!.x).toBeGreaterThan(inside.arrows[0]![0]!.x);
  });
});
