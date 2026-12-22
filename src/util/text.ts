/** Uppercase without diacritics, for alias and option matching (ČIARA → CIARA). */
export function normalizeName(text: string): string {
  return text.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}

const SYMBOLS: Readonly<Record<string, string>> = { c: 'Ø', d: '°', p: '±' };

/**
 * AutoCAD control codes in text: %%c → Ø, %%d → °, %%p → ±, %%% → %, %%nnn → character number,
 * \U+XXXX → Unicode character. Underline / overline / strike switches (%%u, %%o, %%k) are dropped.
 */
export function expandTextCodes(s: string): string {
  return s.replace(
    /%%(?:(%)|([cdp])|(\d{3})|[uok])|\\U\+([0-9a-f]{4})/gi,
    (all, percent?: string, symbol?: string, num?: string, hex?: string) => {
      if (percent) return '%';
      if (symbol) return SYMBOLS[symbol.toLowerCase()]!;
      if (num) return String.fromCharCode(Number(num));
      // Only an upper case U starts a Unicode code.
      if (hex) return all[1] === 'U' ? String.fromCharCode(parseInt(hex, 16)) : all;
      return '';
    },
  );
}

/** One line of text content: control characters become spaces, letters are composed (NFC), no trailing spaces. */
export function cleanText(s: string): string {
  return s.replace(/\r\n|\p{Cc}/gu, ' ').normalize('NFC').trimEnd();
}
