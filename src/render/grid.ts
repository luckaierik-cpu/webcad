/** Adaptive grid spacing: minor step from the 1-2-5 series so that it is at least minPx on screen. */
export function gridSteps(scale: number, minPx = 12): { minor: number; major: number } {
  const raw = minPx / scale;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  let digit = 1;
  for (const d of [1, 2, 5, 10]) {
    if (d * base >= raw) {
      digit = d;
      break;
    }
  }
  const minor = digit * base;
  // Majors every 10 mm-decade: 1→10, 2→10, 5→50, 10→100.
  const major = digit === 2 ? minor * 5 : minor * 10;
  return { minor, major };
}
