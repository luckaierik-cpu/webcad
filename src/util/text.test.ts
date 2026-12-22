import { describe, expect, it } from 'vitest';
import { cleanText, expandTextCodes } from './text';

describe('expandTextCodes (AutoCAD control codes)', () => {
  it('diameter, degree, plus-minus, percent, character number', () => {
    expect(expandTextCodes('%%c12 %%P0.1 45%%D')).toBe('Ø12 ±0.1 45°');
    expect(expandTextCodes('50%%%')).toBe('50%');
    expect(expandTextCodes('%%065')).toBe('A');
    expect(expandTextCodes('50 % a 5%')).toBe('50 % a 5%');
  });
  it('is one pass: an escaped percent does not start another code', () => {
    expect(expandTextCodes('%%%%%%c')).toBe('%%c');
  });
  it('drops underline / overline switches, reads \\U+XXXX', () => {
    expect(expandTextCodes('%%uDiel%%U %%oA')).toBe('Diel A');
    expect(expandTextCodes('\\U+010Cap \\u+0161')).toBe('Čap \\u+0161');
  });
});

describe('cleanText', () => {
  it('makes one line in composed form without trailing spaces', () => {
    expect(cleanText('a\tb\r\nc  ')).toBe('a b c');
    expect(cleanText('č'.normalize('NFD'))).toBe('č');
    expect(cleanText('  x')).toBe('  x');
    expect(cleanText(' \n ')).toBe('');
  });
});
