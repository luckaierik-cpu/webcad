import { expandTextCodes } from '../../util/text';

/** DXF group code / value pair. */
export interface DxfPair {
  readonly code: number;
  readonly value: string;
}

/** Splits ASCII DXF text into group code / value pairs; null when the code lines are not numeric. */
export function tokenize(text: string): DxfPair[] | null {
  const lines = text.split(/\r\n|\r|\n/);
  const out: DxfPair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const codeLine = lines[i]!.trim();
    if (codeLine === '' && i + 2 >= lines.length) break; // trailing newline
    if (!/^-?\d+$/.test(codeLine)) return null;
    const code = parseInt(codeLine, 10);
    if (code === 999) continue; // comment
    out.push({ code, value: lines[i + 1]! });
  }
  return out;
}

/**
 * Number in plain decimal notation (DXF readers do not all accept exponents), at most 10 decimals,
 * always with a decimal point.
 */
export function formatNumber(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`Non-finite DXF number ${v}`);
  let s = v.toFixed(10).replace(/0+$/, '');
  if (s.endsWith('.')) s += '0';
  if (s === '-0.0') s = '0.0';
  return s;
}

/** Accumulates group code / value lines. */
export class DxfBuilder {
  private readonly lines: string[] = [];

  pair(code: number, value: string | number): this {
    // Group codes are right-aligned in 3 columns, as AutoCAD writes them.
    this.lines.push(String(code).padStart(3, ' '));
    this.lines.push(typeof value === 'number' ? this.numberFor(code, value) : value);
    return this;
  }

  /** Point with group codes base, base + 10, base + 20 (z = 0). */
  point(base: number, p: { x: number; y: number }): this {
    return this.pair(base, p.x).pair(base + 10, p.y).pair(base + 20, 0);
  }

  toString(): string {
    return this.lines.join('\r\n') + '\r\n';
  }

  /** Integer group codes (60–99, 170–179, 270–289…) take integers; the rest are reals. */
  private numberFor(code: number, v: number): string {
    const integer =
      (code >= 60 && code <= 99) || (code >= 170 && code <= 179) || (code >= 270 && code <= 289) || (code >= 370 && code <= 389);
    return integer ? String(Math.round(v)) : formatNumber(v);
  }
}

/** ASCII-only text for R12: Ø → %%c, ° → %%d, ± → %%p; other non-ASCII characters lose diacritics or become "?". */
export function dxfText(s: string): string {
  return s
    .replace(/Ø|ø|⌀/g, '%%c')
    .replace(/°/g, '%%d')
    .replace(/±/g, '%%p')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?');
}

/**
 * Text content as ASCII without losing characters: Ø ° ± as control codes, the rest as \U+XXXX, which
 * AutoCAD reads in R12 files too. Literal sequences that would be read as codes are escaped.
 */
export function dxfUnicodeText(s: string): string {
  return s
    .replace(/%/g, (_, i: number) => (/[%Ø°±]/.test((s[i - 1] ?? '') + (s[i + 1] ?? '')) ? '%%%' : '%'))
    .replace(/\\(?=U\+)/g, '\\U+005C')
    .replace(/\^/g, '^ ')
    .replace(/Ø/g, '%%c')
    .replace(/°/g, '%%d')
    .replace(/±/g, '%%p')
    .replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
}

/** Text content from DXF: control codes, \U+XXXX, ^ followed by a space (= ^) or by a letter (control character). */
export function fromDxfText(s: string): string {
  return expandTextCodes(s.replace(/\^(.)/g, (_, c: string) => (c === ' ' ? '^' : ' ')));
}
