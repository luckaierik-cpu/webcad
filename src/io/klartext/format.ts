/** Smallest step of coordinates in the program (mm): 0.1 µm, as in the input ranges of the manual. */
const DECIMALS = 4;

/** Number without sign of plus: at most 4 decimals, no trailing zeros, decimal point, never "-0". */
export function plainNumber(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`Not a number: ${v}`);
  const s = v.toFixed(DECIMALS).replace(/\.?0+$/, '');
  return s === '-0' || s === '' ? '0' : s;
}

/** Number with its sign, as coordinates and Q parameters are written: +20, -14.5, +0. */
export function signedNumber(v: number): string {
  const s = plainNumber(v);
  return s.startsWith('-') ? s : `+${s}`;
}

/**
 * Program name from a file name: the control allows only A–Z, a–z, 0–9, "_" and "-" (Klartext manual,
 * chapter "File names"). Diacritics are dropped, anything else becomes "_".
 */
export function programName(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || 'PROGRAM';
}

/** Numbers the blocks and ends the lines with CRLF. Continuation lines (starting with a space) belong to the block above. */
export function programText(blocks: readonly string[]): string {
  let n = 0;
  const lines = blocks.flatMap((b) => {
    const [first, ...rest] = b.split('\n');
    return [`${n++} ${first}`, ...rest.map((l) => `    ${l}`)];
  });
  const text = lines.map((l) => `${l}\r\n`).join('');
  if (/[^\x20-\x7e\r\n]/.test(text)) throw new Error('The program contains a character outside ASCII');
  return text;
}
