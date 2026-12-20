import { describe, expect, it } from 'vitest';
import { vec } from '../geometry/vec';
import { normalizeName, parseCoordinate, parseNumber, resolveCoordinate } from './parse';

describe('parseCoordinate', () => {
  it('absolute cartesian', () => {
    expect(parseCoordinate('10,20')).toEqual({ kind: 'cartesian', relative: false, x: 10, y: 20 });
    expect(parseCoordinate(' -1.5 , .25 ')).toEqual({ kind: 'cartesian', relative: false, x: -1.5, y: 0.25 });
  });
  it('relative cartesian', () => {
    expect(parseCoordinate('@10,5')).toEqual({ kind: 'cartesian', relative: true, x: 10, y: 5 });
    expect(parseCoordinate('@')).toEqual({ kind: 'cartesian', relative: true, x: 0, y: 0 });
  });
  it('polar', () => {
    expect(parseCoordinate('@50<30')).toEqual({ kind: 'polar', relative: true, dist: 50, angleDeg: 30 });
    expect(parseCoordinate('50<-90')).toEqual({ kind: 'polar', relative: false, dist: 50, angleDeg: -90 });
  });
  it('rejects malformed input', () => {
    for (const s of ['', '10', '10,', ',5', '10,20,30', '@a,b', '10;20', '1,2.3.4', '@<30']) {
      expect(parseCoordinate(s), s).toBeNull();
    }
  });
});

describe('resolveCoordinate', () => {
  it('relative to last point', () => {
    expect(resolveCoordinate(parseCoordinate('@100,50')!, vec(10, 10))).toEqual(vec(110, 60));
  });
  it('relative without last point uses origin', () => {
    expect(resolveCoordinate(parseCoordinate('@3,4')!, null)).toEqual(vec(3, 4));
  });
  it('polar angle in degrees CCW from +X', () => {
    const p = resolveCoordinate(parseCoordinate('@50<30')!, vec(0, 0));
    expect(p.x).toBeCloseTo(50 * Math.cos(Math.PI / 6));
    expect(p.y).toBeCloseTo(25);
  });
  it('absolute ignores last point', () => {
    expect(resolveCoordinate(parseCoordinate('1,2')!, vec(100, 100))).toEqual(vec(1, 2));
  });
});

describe('parseNumber / normalizeName', () => {
  it('numbers', () => {
    expect(parseNumber(' 5 ')).toBe(5);
    expect(parseNumber('2.5')).toBe(2.5);
    expect(parseNumber('2,5')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
  it('strips diacritics and uppercases', () => {
    expect(normalizeName('čiara')).toBe('CIARA');
    expect(normalizeName('Obdĺžnik')).toBe('OBDLZNIK');
    expect(normalizeName(' l ')).toBe('L');
  });
});
