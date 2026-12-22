const INCH = 25.4;
const FOOT = 304.8;
/** US survey foot = 1200/3937 m. */
const US_FOOT = 1200000 / 3937;

/** $INSUNITS code → length of one drawing unit in mm (DXF reference, HEADER section). */
const MM_PER_UNIT: Readonly<Record<number, number>> = {
  1: INCH,
  2: FOOT,
  3: 1609344, // mile
  4: 1,
  5: 10,
  6: 1000,
  7: 1000000,
  8: INCH / 1000000, // microinch
  9: INCH / 1000, // mil
  10: 914.4, // yard
  11: 0.0000001, // angstrom
  12: 0.000001, // nanometre
  13: 0.001, // micron
  14: 100,
  15: 10000,
  16: 100000,
  17: 1000000000000, // gigametre
  18: 149597870700000, // astronomical unit
  19: 9460730472580800000, // light year
  20: 30856775814913670000, // parsec
  21: US_FOOT,
  22: US_FOOT / 12,
  23: 3 * US_FOOT,
  24: 5280 * US_FOOT,
};

/** Units of an imported drawing that are not mm. */
export interface DxfUnits {
  /** $INSUNITS code. */
  readonly code: number;
  /** Everything was multiplied by this to get mm; null = unknown code, taken as mm. */
  readonly factor: number | null;
}

/** Null for millimetres and for drawings without units (missing or 0), which are taken as mm. */
export function dxfUnits(code: number): DxfUnits | null {
  if (!Number.isFinite(code) || code === 0 || code === 4) return null;
  return { code, factor: MM_PER_UNIT[code] ?? null };
}
