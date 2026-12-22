import { readableAngle } from './dimension';
import { angleOf } from './angle';
import { lineShape, textShape, type LineShape, type TextShape } from './shapes';
import { add, dot, fromPolar, perp, scale, sub, type Vec2 } from './vec';

/**
 * Widths of the characters 32–126 in 1/1000 of the font size (Arial / Helvetica). The geometry has no
 * access to real fonts: the renderer fits the drawn text to this width, so that picking, extents and
 * mirroring agree with the screen on every device.
 */
const WIDTHS: readonly number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space … /
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 0 … ?
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // @ … O
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // P … _
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // ` … o
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, // p … ~
];
const OTHER_WIDTHS: Readonly<Record<string, number>> = { Ø: 778, '°': 400, '±': 584, '–': 556, '—': 1000 };
const DEFAULT_WIDTH = 600;
/** Height of capital letters (the text height in CAD) in 1/1000 of the font size. */
const CAP_HEIGHT = 716;

/** Length of a line of text of the given height (mm). */
export function textLength(value: string, height: number): number {
  let sum = 0;
  // A letter with diacritics is as wide as its base letter.
  for (const ch of value.normalize('NFD').replace(/\p{M}/gu, '')) {
    sum += WIDTHS[ch.codePointAt(0)! - 32] ?? OTHER_WIDTHS[ch] ?? DEFAULT_WIDTH;
  }
  return (sum / CAP_HEIGHT) * height;
}

/** Corners of the text box in reading direction: insertion point (bottom left), bottom right, top right, top left. */
export function textCorners(t: TextShape): [Vec2, Vec2, Vec2, Vec2] {
  const u = fromPolar(1, t.angle);
  const along = scale(u, textLength(t.value, t.height));
  const up = scale(perp(u), t.height);
  return [t.pos, add(t.pos, along), add(add(t.pos, along), up), add(t.pos, up)];
}

/** Outline of the text box (picking, extents, highlighting). */
export function textOutline(t: TextShape): LineShape[] {
  const c = textCorners(t);
  return c.map((p, i) => lineShape(p, c[(i + 1) % 4]!));
}

/** True when p lies in the text box (boundary inclusive). */
export function isInsideText(t: TextShape, p: Vec2): boolean {
  const u = fromPolar(1, t.angle);
  const d = sub(p, t.pos);
  const x = dot(d, u);
  const y = dot(d, perp(u));
  return x >= 0 && x <= textLength(t.value, t.height) && y >= 0 && y <= t.height;
}

/**
 * Mirrored text (reflect = the point reflection across the axis). Like AutoCAD with MIRRTEXT = 0 the
 * letters are not mirrored: the text fills the mirrored box and reads left to right or bottom to top.
 */
export function mirrorText(t: TextShape, reflect: (p: Vec2) => Vec2): TextShape {
  const [bottomLeft, bottomRight, , topLeft] = textCorners(t);
  const origin = reflect(bottomLeft);
  // Reflection swaps the sides: reading on in the mirrored direction starts at the old top left corner,
  // reading backwards at the old bottom right one.
  const mirrored = angleOf(sub(reflect(add(t.pos, fromPolar(1, t.angle))), origin));
  const angle = readableAngle(mirrored);
  const kept = dot(fromPolar(1, angle), fromPolar(1, mirrored)) > 0;
  return textShape(reflect(kept ? topLeft : bottomRight), t.height, angle, t.value);
}
