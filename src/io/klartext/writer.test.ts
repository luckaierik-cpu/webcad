import { describe, expect, it } from 'vitest';
import { circleShape } from '../../geometry/shapes';
import { vec } from '../../geometry/vec';
import { holeRefs } from '../../cam/drill';
import type { CamData } from '../../model/cam';
import { plainNumber, programName, programText, signedNumber } from './format';
import { TEST_CAM, TEST_Q, testOperation } from './testdata';
import { writeKlartext } from './writer';

describe('Klartext format', () => {
  it('numbers: sign, at most 4 decimals, no trailing zeros, no minus zero, no exponent', () => {
    expect([20, -14.5, 0, -0, 0.1 + 0.2, 1 / 3, -0.00001, 99999.9999, 100, 1e-7].map(signedNumber)).toEqual([
      '+20', '-14.5', '+0', '+0', '+0.3', '+0.3333', '+0', '+99999.9999', '+100', '+0',
    ]);
    expect(plainNumber(1500)).toBe('1500');
    expect(() => signedNumber(NaN)).toThrow();
    expect(() => signedNumber(Infinity)).toThrow();
  });
  it('program name: only characters the control allows', () => {
    expect(programName('ukazkovy-dielec')).toBe('ukazkovy-dielec');
    expect(programName('Čap Ø12 (ľavý).v2')).toBe('Cap_12_lavy_v2');
    expect(programName('  ')).toBe('PROGRAM');
    expect(programName('žltý')).toBe('zlty');
  });
  it('text: numbered blocks, continuation lines, CRLF, ASCII only', () => {
    expect(programText(['A', 'B ~\nC', 'D'])).toBe('0 A\r\n1 B ~\r\n    C\r\n2 D\r\n');
    expect(() => programText(['Ø'])).toThrow();
  });
});

const change = (patch: Partial<CamData>): CamData => ({ ...TEST_CAM, ...patch });
const lines = (cam: CamData) => writeKlartext('P', cam).split('\r\n');

describe('writeKlartext', () => {
  it('4 × Ø12, cycle 200: the whole program', () => {
    expect(writeKlartext('VRTANIE', TEST_CAM)).toBe(
      [
        '0 BEGIN PGM VRTANIE MM',
        '1 BLK FORM 0.1 Z X+0 Y+0 Z-20',
        '2 BLK FORM 0.2 X+200 Y+100 Z+0',
        '3 TOOL CALL 5 Z S800 F120',
        '4 L Z+100 R0 FMAX M13',
        '5 CYCL DEF 200 DRILLING ~',
        '    Q200=+2       ;SET-UP CLEARANCE ~',
        '    Q201=-20      ;DEPTH ~',
        '    Q206=+120     ;FEED RATE FOR PLNGNG ~',
        '    Q202=+5       ;PLUNGING DEPTH ~',
        '    Q210=+0       ;DWELL TIME AT TOP ~',
        '    Q203=+0       ;SURFACE COORDINATE ~',
        '    Q204=+50      ;2ND SET-UP CLEARANCE ~',
        '    Q211=+0       ;DWELL TIME AT DEPTH ~',
        '    Q395=+0       ;DEPTH REFERENCE',
        '6 CALL LBL 1',
        '7 L Z+100 R0 FMAX M9',
        '8 M30',
        '9 LBL 1',
        '10 L X+20 Y+20 R0 FMAX M99',
        '11 L X+180 Y+20 R0 FMAX M99',
        '12 L X+180 Y+80 R0 FMAX M99',
        '13 L X+20 Y+80 R0 FMAX M99',
        '14 LBL 0',
        '15 END PGM VRTANIE MM',
        '',
      ].join('\r\n'),
    );
  });
  it('coordinates are measured from the datum', () => {
    const l = lines(change({ datum: vec(100, 50) }));
    expect(l).toContain('1 BLK FORM 0.1 Z X-100 Y-50 Z-20');
    expect(l).toContain('10 L X-80 Y-30 R0 FMAX M99');
  });
  it('operations on the same holes share one LBL, other holes get their own', () => {
    const other = holeRefs([{ ...circleShape(vec(100, 50), 20), id: 'x' }]);
    const l = lines(
      change({ operations: [testOperation('o1', 240, 't2'), testOperation('o2', 200, 't1'), testOperation('o3', 201, 't3', { holes: other }), testOperation('o4', 207, 't4')] }),
    );
    expect(l.filter((s) => / CALL LBL /.test(s)).map((s) => s.replace(/^\d+ /, ''))).toEqual(['CALL LBL 1', 'CALL LBL 1', 'CALL LBL 2', 'CALL LBL 1']);
    expect(l.filter((s) => /^\d+ LBL [1-9]/.test(s))).toHaveLength(2);
    expect(l.filter((s) => s.endsWith('M99'))).toHaveLength(5);
    // Subprograms come after the end of the main program.
    expect(l.findIndex((s) => s.endsWith('M30'))).toBeLessThan(l.findIndex((s) => /^\d+ LBL 1$/.test(s)));
  });
  it('calls a tool once for consecutive operations and again after another tool', () => {
    const l = lines(change({ operations: ['t1', 't1', 't2', 't1'].map((t, i) => testOperation(`o${i}`, 200, t)) }));
    expect(l.filter((s) => s.includes('TOOL CALL')).map((s) => s.replace(/^\d+ /, ''))).toEqual([
      'TOOL CALL 5 Z S800 F120', 'TOOL CALL 3 Z S1500 F100', 'TOOL CALL 5 Z S800 F120',
    ]);
  });
  it('without coolant: M3 and no M9', () => {
    const l = lines(change({ operations: [testOperation('o1', 200, 't1', { coolant: false })] }));
    expect(l).toContain('4 L Z+100 R0 FMAX M3');
    expect(l).toContain('7 L Z+100 R0 FMAX');
  });
  it('tapping needs no feed rate of the tool; the other cycles do', () => {
    expect(lines(change({ operations: [testOperation('o1', 207, 't4')] }))).toContain('3 TOOL CALL 20 Z S300');
    expect(() => lines(change({ operations: [testOperation('o1', 200, 't4')] }))).toThrow('feed');
  });
  it('writes only the parameters the software version knows', () => {
    const q = (cam: CamData) => lines(cam).filter((s) => s.startsWith('    ')).map((s) => s.trim().split('=')[0]);
    const centering = { operations: [testOperation('o1', 240, 't2')] };
    expect(q(change({ ...centering, tncVersion: 11 })).slice(-1)).toEqual(['Q204']);
    expect(q(change({ ...centering, tncVersion: 16 })).slice(-2)).toEqual(['Q342', 'Q253']);
    expect(q(change({ tncVersion: 2 }))).not.toContain('Q395');
    // The last parameter has no "~", whichever it is.
    for (const tncVersion of [2, 11, 18]) expect(lines(change({ ...centering, tncVersion })).filter((s) => s.startsWith('    ')).pop()).not.toContain('~');
  });
  it.each([
    ['software version', { tncVersion: null }],
    ['stock', { stock: null }],
    ['datum', { datum: null }],
    ['clearance height', { safeZ: null }],
    ['tool', { tools: [] }],
    ['tool number', { tools: TEST_CAM.tools.map((t) => ({ ...t, number: null })) }],
    ['speed', { tools: TEST_CAM.tools.map((t) => ({ ...t, speed: null })) }],
    ['coolant', { operations: [testOperation('o1', 200, 't1', { coolant: null })] }],
    ['Q201', { operations: [testOperation('o1', 200, 't1', { q: { ...TEST_Q[200], Q201: undefined } })] }],
    ['holes', { operations: [testOperation('o1', 200, 't1', { holes: [] })] }],
    ['operations', { operations: [] }],
  ] as const)('refuses to write a program without %s instead of making it up', (what, patch) => {
    expect(() => writeKlartext('P', change(patch))).toThrow(`Missing ${what}`);
  });
});
