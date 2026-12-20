import { angleOf, isAngleInCcwRange, normalizeAngle } from './angle';
import { arcEndPoint, arcStartPoint, pointOnCircle } from './arc';
import { dimensionShape, lineShape, type ArcShape, type CircleShape, type DimensionShape, type LineShape } from './shapes';
import { EPS_DIR, EPS_POINT } from './tolerance';
import { add, distance, dot, fromPolar, length, midpoint, normalize, perp, scale, sub, vec, type Vec2 } from './vec';

/** Sizes of the dimension elements (one unit system: mm for the drawing, px for the screen). */
export interface DimStyle {
  readonly textHeight: number;
  readonly arrowSize: number;
  /** Extension line beyond the dimension line (DIMEXE). */
  readonly extBeyond: number;
  /** Gap between the measured point and the extension line (DIMEXO). */
  readonly extOffset: number;
  /** Gap between the dimension line and the text (DIMGAP). */
  readonly textGap: number;
}

/** Fixed ISO-25 dimension style (mm): used for DXF, picking and extents. */
export const DIM_STYLE: DimStyle = {
  textHeight: 2.5,
  arrowSize: 2.5,
  extBeyond: 1.25,
  extOffset: 0.625,
  textGap: 0.625,
};

/** Dimension element sizes on the screen (px): readable at every zoom, independent of the scale. */
export const SCREEN_DIM_PX: DimStyle = {
  textHeight: 13,
  arrowSize: 9,
  extBeyond: 4,
  extOffset: 2,
  textGap: 3,
};

/** The on-screen style expressed in mm for a camera scale (px per mm). */
export function screenDimStyle(pxPerMm: number): DimStyle {
  const k = 1 / pxPerMm;
  return {
    textHeight: SCREEN_DIM_PX.textHeight * k,
    arrowSize: SCREEN_DIM_PX.arrowSize * k,
    extBeyond: SCREEN_DIM_PX.extBeyond * k,
    extOffset: SCREEN_DIM_PX.extOffset * k,
    textGap: SCREEN_DIM_PX.textGap * k,
  };
}

/** Closed filled arrow: half of its base width relative to its length (AutoCAD: width = size / 3). */
const ARROW_HALF_WIDTH = 1 / 6;
/** Approximate character width relative to text height (used for extents and fit decisions). */
export const CHAR_WIDTH = 0.7;

export interface DimText {
  /** Middle-center of the text. */
  readonly pos: Vec2;
  /** Reading direction, radians; always readable (left to right or bottom to top). */
  readonly angle: number;
  readonly height: number;
  readonly value: string;
}

/** Derived drawing of a dimension. */
export interface DimGeometry {
  readonly lines: readonly LineShape[];
  /** Filled arrow triangles (tip first). */
  readonly arrows: readonly (readonly Vec2[])[];
  readonly text: DimText;
}

/**
 * Dimension number per STN: at most 2 decimals, trailing zeros removed, decimal comma.
 * 12.5 → "12,5", 10 → "10", 3.14159 → "3,14".
 */
export function formatDimNumber(v: number): string {
  const r = Math.round(v * 100) / 100;
  const s = (r === 0 ? 0 : r).toFixed(2).replace(/\.?0+$/, '');
  return s.replace('.', ',');
}

/** Measured value of a dimension (mm). */
export function dimensionValue(d: DimensionShape): number {
  switch (d.dimType) {
    case 'linear':
      return Math.abs(dot(sub(d.p2, d.p1), fromPolar(1, d.rotation)));
    case 'aligned':
    case 'radius':
    case 'diameter':
      return distance(d.p1, d.p2);
  }
}

/** Text of a dimension including the R / Ø prefix. */
export function dimensionText(d: DimensionShape): string {
  const n = formatDimNumber(dimensionValue(d));
  return d.dimType === 'radius' ? `R${n}` : d.dimType === 'diameter' ? `Ø${n}` : n;
}

export const textWidth = (text: string, height: number): number => text.length * CHAR_WIDTH * height;

/**
 * Turns a direction into a readable text angle: text never reads upside down. Directions pointing
 * left or straight down are flipped by π; vertical text reads bottom to top.
 */
export function readableAngle(a: number): number {
  const n = normalizeAngle(a);
  return n > Math.PI / 2 + EPS_DIR && n <= (3 * Math.PI) / 2 + EPS_DIR ? normalizeAngle(n - Math.PI) : n;
}

/** Arrow with its tip at tip; back = unit direction from the tip towards the arrow's base. */
function arrow(tip: Vec2, back: Vec2, st: DimStyle): Vec2[] {
  const base = add(tip, scale(back, st.arrowSize));
  const w = scale(perp(back), st.arrowSize * ARROW_HALF_WIDTH);
  return [tip, add(base, w), sub(base, w)];
}

/** Text placed above a line through `at` with direction `dir` (ISO: DIMTAD = 1, text aligned). */
function textAbove(at: Vec2, dir: number, value: string, st: DimStyle): DimText {
  const h = st.textHeight;
  const angle = readableAngle(dir);
  const up = perp(fromPolar(1, angle));
  return { pos: add(at, scale(up, st.textGap + h / 2)), angle, height: h, value };
}

/** Direction of the dimension line of a linear or aligned dimension (radians). */
export function linearDirection(d: DimensionShape): number {
  if (d.dimType !== 'aligned') return d.rotation;
  return distance(d.p1, d.p2) < EPS_POINT ? 0 : angleOf(sub(d.p2, d.p1));
}

/** Ends of the dimension line of a linear/aligned dimension (feet of p1 and p2 on it). */
export function dimensionLineEnds(d: DimensionShape): { d1: Vec2; d2: Vec2 } {
  const n = perp(fromPolar(1, linearDirection(d)));
  const foot = (p: Vec2) => add(p, scale(n, dot(sub(d.loc, p), n)));
  return { d1: foot(d.p1), d2: foot(d.p2) };
}

/** Linear and aligned dimensions: the dimension line has direction dir and passes through loc. */
function linearGeometry(d: DimensionShape, value: string, st: DimStyle): DimGeometry {
  const dir = linearDirection(d);
  const u = fromPolar(1, dir);
  const { d1, d2 } = dimensionLineEnds(d);
  const lines: LineShape[] = [];
  for (const [p, q] of [
    [d.p1, d1],
    [d.p2, d2],
  ] as const) {
    const v = sub(q, p);
    const len = length(v);
    if (len < EPS_POINT) continue; // measured point lies on the dimension line: no extension line
    const e = scale(v, 1 / len);
    lines.push(lineShape(add(p, scale(e, st.extOffset)), add(q, scale(e, st.extBeyond))));
  }
  const span = distance(d1, d2);
  const along = normalize(sub(d2, d1)) ?? u;
  const asz = st.arrowSize;
  const arrows: Vec2[][] = [];
  if (span >= 2 * asz) {
    lines.push(lineShape(d1, d2));
    arrows.push(arrow(d1, along, st), arrow(d2, scale(along, -1), st));
  } else {
    // Arrows do not fit: place them outside, pointing at the extension lines.
    lines.push(lineShape(sub(d1, scale(along, 2 * asz)), add(d2, scale(along, 2 * asz))));
    arrows.push(arrow(d1, scale(along, -1), st), arrow(d2, along, st));
  }
  return { lines, arrows, text: textAbove(midpoint(d1, d2), dir, value, st) };
}

/** Radius: arrow on the curve; the line runs from the center (text inside) or outwards to the text. */
function radiusGeometry(d: DimensionShape, value: string, st: DimStyle): DimGeometry {
  const c = d.p1;
  const q = d.p2;
  const r = distance(c, q);
  const dir = normalize(sub(q, c)) ?? vec(1, 0);
  const w = textWidth(value, st.textHeight);
  const asz = st.arrowSize;
  const t = dot(sub(d.loc, c), dir);
  let s: number;
  let line: LineShape;
  let arr: Vec2[];
  if (t > r) {
    s = Math.max(t, r + asz + w / 2);
    line = lineShape(q, add(c, scale(dir, s + w / 2)));
    arr = arrow(q, dir, st);
  } else {
    const hi = r - asz - w / 2;
    s = hi > w / 2 ? Math.min(Math.max(t, w / 2), hi) : r / 2;
    line = lineShape(c, q);
    arr = arrow(q, scale(dir, -1), st);
  }
  return { lines: [line], arrows: [arr], text: textAbove(add(c, scale(dir, s)), angleOf(dir), value, st) };
}

/** Diameter: line through the center with arrows at both circle points; text inside or beyond p2/p1. */
function diameterGeometry(d: DimensionShape, value: string, st: DimStyle): DimGeometry {
  const c = midpoint(d.p1, d.p2);
  const r = distance(d.p1, d.p2) / 2;
  const dir = normalize(sub(d.p2, d.p1)) ?? vec(1, 0);
  const w = textWidth(value, st.textHeight);
  const asz = st.arrowSize;
  const t = dot(sub(d.loc, c), dir);
  let s = t;
  let line = lineShape(d.p1, d.p2);
  if (Math.abs(t) + w / 2 > r - asz) {
    const sign = t >= 0 ? 1 : -1;
    s = sign * Math.max(Math.abs(t), r + asz + w / 2);
    line = lineShape(sign > 0 ? d.p1 : d.p2, add(c, scale(dir, s + (sign * w) / 2)));
  }
  return {
    lines: [line],
    arrows: [arrow(d.p1, dir, st), arrow(d.p2, scale(dir, -1), st)],
    text: textAbove(add(c, scale(dir, s)), angleOf(dir), value, st),
  };
}

/** Derives lines, arrows and text of a dimension (pure; nothing of this is stored). The style is in mm (default) or screen-sized (see screenDimStyle). */
export function dimensionGeometry(d: DimensionShape, st: DimStyle = DIM_STYLE): DimGeometry {
  const value = dimensionText(d);
  switch (d.dimType) {
    case 'linear':
    case 'aligned':
      return linearGeometry(d, value, st);
    case 'radius':
      return radiusGeometry(d, value, st);
    case 'diameter':
      return diameterGeometry(d, value, st);
  }
}

/** Corners of the text box (counter-clockwise, starting bottom-left in reading direction). */
export function textBox(t: DimText): Vec2[] {
  const u = fromPolar(textWidth(t.value, t.height) / 2, t.angle);
  const v = scale(perp(fromPolar(1, t.angle)), t.height / 2);
  return [sub(sub(t.pos, u), v), sub(add(t.pos, u), v), add(add(t.pos, u), v), add(sub(t.pos, u), v)];
}

/** Lines used to pick a dimension: its lines and the outline of its text. */
export function dimensionPickLines(d: DimensionShape): LineShape[] {
  const g = dimensionGeometry(d);
  const box = textBox(g.text);
  return [...g.lines, ...box.map((p, i) => lineShape(p, box[(i + 1) % 4]!))];
}

/** All points that bound the drawn dimension (lines, arrows, text box). */
export function dimensionPoints(d: DimensionShape): Vec2[] {
  const g = dimensionGeometry(d);
  return [...g.lines.flatMap((l) => [l.p1, l.p2]), ...g.arrows.flat(), ...textBox(g.text)];
}

/**
 * Linear dimension between two points: horizontal or vertical according to where loc lies (as in
 * AutoCAD: outside the span vertically → horizontal dimension, outside horizontally → vertical).
 */
export function autoLinearRotation(p1: Vec2, p2: Vec2, loc: Vec2): number {
  const dx = Math.max(Math.min(p1.x, p2.x) - loc.x, loc.x - Math.max(p1.x, p2.x), 0);
  const dy = Math.max(Math.min(p1.y, p2.y) - loc.y, loc.y - Math.max(p1.y, p2.y), 0);
  if (dx > dy) return Math.PI / 2;
  if (dy > dx) return 0;
  // Inside the box or equally outside: measure the larger extent.
  return Math.abs(p2.x - p1.x) >= Math.abs(p2.y - p1.y) ? 0 : Math.PI / 2;
}

/** Point on a circle or arc in the direction of p from the center (arcs: clamped to the nearer end). */
export function curvePointTowards(c: CircleShape | ArcShape, p: Vec2): Vec2 {
  const a = distance(p, c.center) < EPS_POINT ? (c.kind === 'arc' ? c.start : 0) : angleOf(sub(p, c.center));
  if (c.kind === 'circle' || isAngleInCcwRange(a, c.start, c.end)) return pointOnCircle(c.center, c.r, a);
  const s = arcStartPoint(c);
  const e = arcEndPoint(c);
  return distance(p, s) <= distance(p, e) ? s : e;
}

/** Radius dimension of a circle/arc with the text towards loc. */
export const radiusDimension = (c: CircleShape | ArcShape, loc: Vec2): DimensionShape =>
  dimensionShape('radius', c.center, curvePointTowards(c, loc), loc);

/** Diameter dimension of a circle/arc with the text towards loc (p2 is the point nearer to loc). */
export function diameterDimension(c: CircleShape | ArcShape, loc: Vec2): DimensionShape {
  const p2 = curvePointTowards(c, loc);
  return dimensionShape('diameter', sub(scale(c.center, 2), p2), p2, loc);
}
