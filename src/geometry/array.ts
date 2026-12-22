import { TAU } from './angle';
import { EPS_DIR, EPS_POINT } from './tolerance';
import { vec, type Vec2 } from './vec';

const isCount = (n: number): boolean => Number.isInteger(n) && n >= 1;

/** False for NaN, infinity and lengths too short to separate two copies. */
const isSpacing = (d: number): boolean => Number.isFinite(d) && Math.abs(d) > EPS_POINT;

/** True for ±360° (up to rounding noise). */
export const isFullTurn = (angle: number): boolean => Math.abs(Math.abs(angle) - TAU) < EPS_DIR;

/**
 * Offsets of the copies in a rectangular array, row by row, without the original at (0, 0).
 * rowSpacing is along Y, columnSpacing along X; negative values go down / left. The spacing of a
 * single row or column is ignored. Null for invalid counts or a zero spacing that is needed.
 */
export function rectangularArrayOffsets(
  rows: number,
  columns: number,
  rowSpacing: number,
  columnSpacing: number,
): Vec2[] | null {
  if (!isCount(rows) || !isCount(columns)) return null;
  if ((rows > 1 && !isSpacing(rowSpacing)) || (columns > 1 && !isSpacing(columnSpacing))) return null;
  const out: Vec2[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      if (r || c) out.push(vec(c ? c * columnSpacing : 0, r ? r * rowSpacing : 0));
    }
  }
  return out;
}

/**
 * Rotation angles (radians) of the copies in a polar array, without the original at 0. count includes
 * the original. A full turn is divided into count steps; a smaller angle spans from the original to
 * the last item. Negative fill = clockwise. Null for an invalid count, zero angle or more than a turn.
 */
export function polarArrayAngles(count: number, fill: number): number[] | null {
  const full = isFullTurn(fill);
  if (!isCount(count) || !Number.isFinite(fill) || Math.abs(fill) < EPS_DIR) return null;
  if (!full && Math.abs(fill) > TAU) return null;
  const step = full ? fill / count : fill / (count - 1);
  return Array.from({ length: count - 1 }, (_, i) => (i + 1) * step);
}
