import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dimensionGeometry, dimensionText } from '../../geometry/dimension';
import { arcShape, circleShape, dimensionShape, lineShape, polylineShape, textShape } from '../../geometry/shapes';
import { textLength } from '../../geometry/text';
import { scaleShape } from '../../geometry/transform';
import { vec } from '../../geometry/vec';
import type { DocumentSnapshot } from '../../model/document';
import { makeEntity, type Entity } from '../../model/entities';
import { defaultLayer } from '../../model/layer';
import { readDxf, type DxfIds } from './reader';
import { dxfText, dxfUnicodeText, formatNumber, fromDxfText, tokenize } from './tokens';
import { dxfLayerNames, writeDxf } from './writer';
import { EMPTY_CAM } from '../../model/cam';

function idSource(): DxfIds {
  let e = 0;
  let l = 0;
  return { allocId: () => `e${++e}`, allocLayerId: () => `l${++l}` };
}

const layers = [
  defaultLayer(),
  { id: 'l1', name: 'Obrys', color: 1, visible: true, locked: false },
  { id: 'l2', name: 'Kóty a texty', color: 3, visible: false, locked: true },
];
const rect = polylineShape(
  [
    { x: 0, y: 0, bulge: 0 },
    { x: 95, y: 0, bulge: Math.tan(Math.PI / 8) },
    { x: 100, y: 5, bulge: 0 },
    { x: 100, y: 50, bulge: 0 },
    { x: 0, y: 50, bulge: 0 },
  ],
  true,
);
const doc: DocumentSnapshot = {
  layers,
  currentLayerId: '0',
  cam: EMPTY_CAM,
  entities: [
    makeEntity(lineShape(vec(0, 0), vec(10, 5)), 'a', '0'),
    makeEntity(circleShape(vec(50, 25), 10), 'b', 'l1'),
    makeEntity(arcShape(vec(0, 0), 5, 0.25, 4), 'c', 'l1'),
    makeEntity(rect, 'd', 'l1'),
    makeEntity(polylineShape([{ x: 0, y: 0, bulge: 0 }, { x: 5, y: 5, bulge: 0 }], false), 'e', 'l1'),
    makeEntity(dimensionShape('linear', vec(0, 0), vec(100, 0), vec(50, -10), 0), 'f', 'l2'),
    makeEntity(dimensionShape('linear', vec(100, 0), vec(100, 50), vec(110, 25), Math.PI / 2), 'g', 'l2'),
    makeEntity(dimensionShape('aligned', vec(0, 0), vec(30, 40), vec(-8, 6)), 'h', 'l2'),
    makeEntity(dimensionShape('radius', vec(50, 25), vec(60, 25), vec(70, 25)), 'i', 'l2'),
    makeEntity(dimensionShape('diameter', vec(40, 25), vec(60, 25), vec(52.5, 25)), 'j', 'l2'),
    makeEntity(textShape(vec(5, 60), 3.5, Math.PI / 6, 'Čap Ø12 ±0,1 – ľščťžýáíéúäôňďĺŕ'), 'k', 'l2'),
  ],
};

/** Group code / value pairs of a section's records of one type. */
function recordsOf(dxf: string, type: string): string[][] {
  const pairs = tokenize(dxf)!;
  const out: string[][] = [];
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i]!.code === 0 && pairs[i]!.value === type) {
      const rec: string[] = [];
      for (let j = i + 1; j < pairs.length && pairs[j]!.code !== 0; j++) rec.push(`${pairs[j]!.code}=${pairs[j]!.value}`);
      out.push(rec);
    }
  }
  return out;
}

describe('DXF tokens', () => {
  it('formats numbers without exponents', () => {
    expect(formatNumber(1e-12)).toBe('0.0');
    expect(formatNumber(-0)).toBe('0.0');
    expect(formatNumber(100)).toBe('100.0');
    expect(formatNumber(2.5)).toBe('2.5');
    expect(formatNumber(1e21 / 1e5)).toBe('10000000000000000.0');
    expect(formatNumber(1 / 3)).toBe('0.3333333333');
    expect(() => formatNumber(NaN)).toThrow();
  });
  it('tokenizes CRLF/LF, skips comments, rejects non-numeric codes', () => {
    expect(tokenize('  0\r\nSECTION\n999\nhello\n  2\nENTITIES\n')).toEqual([
      { code: 0, value: 'SECTION' },
      { code: 2, value: 'ENTITIES' },
    ]);
    expect(tokenize('x\ny\n')).toBeNull();
  });
  it('maps special characters to R12 control codes and back', () => {
    expect(dxfText('Ø12,5')).toBe('%%c12,5');
    expect(dxfText('45°±0,1 Kóta')).toBe('45%%d%%p0,1 Kota');
    expect(fromDxfText('%%C10 %%d %%%')).toBe('Ø10 ° %');
  });
});

describe('DXF text content', () => {
  const cases = ['Čap Ø12', '45° ±0,1', '100 %', '%%c', '%Ø', '100%%', 'a\\b', '\\U+0041', 'x^2 ^ y', '😀', 'Ľ „x“'];
  it.each(cases)('%s survives the round trip as ASCII', (v) => {
    const coded = dxfUnicodeText(v);
    expect(coded).toMatch(/^[\x20-\x7e]*$/);
    expect(fromDxfText(coded)).toBe(v);
  });
  it('writes letters with diacritics as \\U+XXXX', () => {
    expect(dxfUnicodeText('Čaj Ø5')).toBe('\\U+010Caj %%c5');
  });
});

describe('DXF writer (R12)', () => {
  const dxf = writeDxf(doc);

  it('is ASCII AC1009 without R13+ entities', () => {
    expect(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(dxf)).toBe(true);
    expect(dxf).toContain('$ACADVER\r\n  1\r\nAC1009');
    expect(dxf).not.toContain('LWPOLYLINE');
    // No exponents in numbers (the hex digits of \U+XXXX codes are not numbers).
    expect(dxf.replace(/\\U\+[0-9A-F]{4}/g, '')).not.toMatch(/\d[eE][+-]?\d/);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });

  it('writes layers with ACI colors, off as negative color, locked flag', () => {
    const recs = recordsOf(dxf, 'LAYER').filter((r) => r.some((p) => p.startsWith('2=')));
    expect(recs).toHaveLength(3);
    expect(recs[1]).toEqual(expect.arrayContaining(['2=OBRYS', '62=1', '70=0']));
    expect(recs[2]).toEqual(expect.arrayContaining(['2=KOTY_A_TEXTY', '62=-3', '70=4']));
  });

  it('writes polylines as POLYLINE/VERTEX/SEQEND with bulges and the closed flag', () => {
    const pl = recordsOf(dxf, 'POLYLINE');
    expect(pl).toHaveLength(2);
    expect(pl[0]).toEqual(expect.arrayContaining(['66=1', '70=1']));
    expect(recordsOf(dxf, 'VERTEX')).toHaveLength(7);
    expect(recordsOf(dxf, 'SEQEND')).toHaveLength(2);
    expect(dxf).toContain(` 42\r\n${formatNumber(Math.tan(Math.PI / 8))}`);
  });

  it('writes every dimension with its own anonymous block *Dn', () => {
    const dims = recordsOf(dxf, 'DIMENSION');
    expect(dims).toHaveLength(5);
    expect(dims.map((d) => d.find((p) => p.startsWith('2=')))).toEqual(['2=*D1', '2=*D2', '2=*D3', '2=*D4', '2=*D5']);
    expect(dims.map((d) => d.find((p) => p.startsWith('70=')))).toEqual(['70=0', '70=0', '70=1', '70=4', '70=3']);
    expect(dims.map((d) => d.find((p) => p.startsWith('1=')))).toEqual(['1=100', '1=50', '1=50', '1=R10', '1=%%c20']);
    expect(dims[1]).toContain('50=90.0');
    const blocks = recordsOf(dxf, 'BLOCK');
    expect(blocks.map((b) => b.find((p) => p.startsWith('2=')))).toEqual(['2=*D1', '2=*D2', '2=*D3', '2=*D4', '2=*D5']);
    expect(blocks.every((b) => b.includes('70=1'))).toBe(true);
    expect(recordsOf(dxf, 'SOLID')).toHaveLength(9); // radius has one arrow
    expect(recordsOf(dxf, 'TEXT').map((t) => t.find((p) => p.startsWith('1=')))).toContain('1=%%c20');
  });

  it('uses a decimal comma in dimension text', () => {
    const d = { ...doc, entities: [makeEntity(dimensionShape('aligned', vec(0, 0), vec(12.5, 0), vec(0, 5)), 'x', '0')] };
    expect(recordsOf(writeDxf(d), 'DIMENSION')[0]).toContain('1=12,5');
  });

  it('writes TEXT with a TrueType style, so that AutoCAD shows letters with diacritics', () => {
    const rec = recordsOf(dxf, 'TEXT').find((t) => t.includes('8=KOTY_A_TEXTY'))!;
    expect(rec).toEqual(expect.arrayContaining(['10=5.0', '20=60.0', '40=3.5', '50=30.0', '7=WEBCAD']));
    expect(rec.find((p) => p.startsWith('1='))).toMatch(/^1=\\U\+010Cap %%c12 %%p0,1/);
    expect(recordsOf(dxf, 'STYLE').find((r) => r.includes('2=WEBCAD'))).toContain('3=arial.ttf');
  });

  it('writes an empty drawing', () => {
    const empty = writeDxf({ layers: [defaultLayer()], entities: [], currentLayerId: '0', cam: EMPTY_CAM });
    expect(empty).toContain('ENTITIES');
    const r = readDxf(empty, idSource());
    expect(r.ok && r.data.snapshot.entities).toEqual([]);
  });
});

describe('DXF layer names', () => {
  it('sanitizes, keeps 0, makes names unique and at most 31 characters', () => {
    const n = dxfLayerNames([
      defaultLayer(),
      { id: 'a', name: 'Osi stredové', color: 1, visible: true, locked: false },
      { id: 'b', name: 'osi-stredove', color: 1, visible: true, locked: false },
      { id: 'c', name: 'OSI STREDOVE', color: 1, visible: true, locked: false },
      { id: 'd', name: 'x'.repeat(40), color: 1, visible: true, locked: false },
      { id: 'e', name: 'x'.repeat(40), color: 1, visible: true, locked: false },
      { id: 'f', name: '0', color: 1, visible: true, locked: false },
    ]);
    expect([...n.values()]).toEqual([
      '0',
      'OSI_STREDOVE',
      'OSI-STREDOVE',
      'OSI_STREDOVE_2',
      'X'.repeat(31),
      `${'X'.repeat(29)}_2`,
      '0_2',
    ]);
  });
});

/**
 * Compares shapes ignoring ids and layer ids, with numeric tolerance. Dimensions are compared by
 * their drawn geometry: DXF stores equivalent definition points (e.g. loc on the dimension line).
 */
function expectSameShape(a: Entity, b: Entity): void {
  const strip = (e: Entity) => {
    if (e.kind === 'dimension') return { dimType: e.dimType, geometry: dimensionGeometry(e) };
    const { id: _i, layerId: _l, ...s } = e;
    return s;
  };
  const near = (x: unknown, y: unknown): void => {
    if (typeof x === 'number') expect(y as number).toBeCloseTo(x, 9);
    else if (Array.isArray(x)) {
      expect((y as unknown[]).length).toBe(x.length);
      x.forEach((v, i) => near(v, (y as unknown[])[i]));
    } else if (typeof x === 'object' && x !== null) {
      for (const k of Object.keys(x)) near((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k]);
    } else expect(y).toEqual(x);
  };
  near(strip(a), strip(b));
}

describe('DXF round trip (export → import)', () => {
  it('restores all supported entities, layers and dimension values', () => {
    const r = readDxf(writeDxf(doc), idSource());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { snapshot, skipped, units, degenerate, total } = r.data;
    expect(total).toBe(doc.entities.length);
    expect(skipped).toEqual({});
    expect(units).toBeNull();
    expect(degenerate).toEqual({});
    expect(snapshot.entities).toHaveLength(doc.entities.length);
    snapshot.entities.forEach((e, i) => expectSameShape(doc.entities[i]!, e));
    expect(snapshot.layers.map((l) => [l.name, l.color, l.visible, l.locked])).toEqual([
      ['0', 7, true, false],
      ['OBRYS', 1, true, false],
      ['KOTY_A_TEXTY', 3, false, true],
    ]);
    const byLayer = new Map(snapshot.layers.map((l) => [l.id, l.name]));
    expect(snapshot.entities.map((e) => byLayer.get(e.layerId))).toEqual([
      '0', 'OBRYS', 'OBRYS', 'OBRYS', 'OBRYS', 'KOTY_A_TEXTY', 'KOTY_A_TEXTY', 'KOTY_A_TEXTY', 'KOTY_A_TEXTY', 'KOTY_A_TEXTY', 'KOTY_A_TEXTY',
    ]);
    const texts = snapshot.entities.filter((e) => e.kind === 'dimension').map((e) => (e.kind === 'dimension' ? dimensionText(e) : ''));
    expect(texts).toEqual(['100', '50', '50', 'R10', 'Ø20']);
  });
});

const lwDxf = (body: string, header = '') =>
  ['0', 'SECTION', '2', 'HEADER', header, '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER',
    '0', 'LAYER', '2', 'Steny', '70', '1', '62', '5', '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES', body, '0', 'ENDSEC', '0', 'EOF']
    .filter((l) => l !== '')
    .join('\n');

describe('DXF reader (newer files and edge cases)', () => {
  it('reads LWPOLYLINE with bulges, frozen layers and unknown layers; summarizes skipped types', () => {
    const body = [
      '0', 'LWPOLYLINE', '8', 'Steny', '90', '3', '70', '1',
      '10', '0', '20', '0', '42', '1', '10', '10', '20', '0', '10', '10', '20', '10',
      '0', 'TEXT', '8', '0', '1', 'ahoj',
      '0', 'TEXT', '8', '0', '1', 'ahoj',
      '0', 'HATCH', '8', '0',
      '0', 'LINE', '8', 'Nova', '10', '0', '20', '0', '11', '5', '21', '0',
      '0', 'LINE', '8', '0', '10', '1', '20', '1', '11', '1', '21', '1',
      '0', 'CIRCLE', '8', '0', '67', '1', '10', '0', '20', '0', '40', '1',
    ].join('\n');
    const r = readDxf(lwDxf(body, '9\n$INSUNITS\n70\n1'), idSource());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { snapshot, skipped, units, degenerate, paperSpace, total } = r.data;
    expect(total).toBe(7);
    expect(skipped).toEqual({ TEXT: 2, HATCH: 1 });
    expect(units).toEqual({ code: 1, factor: 25.4 });
    expect(degenerate).toEqual({ LINE: 1 });
    expect(paperSpace).toEqual({ CIRCLE: 1 });
    expect(snapshot.layers.map((l) => [l.name, l.visible])).toEqual([['0', true], ['Steny', false], ['Nova', true]]);
    const pl = snapshot.entities[0]!;
    expect(pl).toMatchObject({ kind: 'polyline', closed: true });
    if (pl.kind !== 'polyline') return;
    expect(pl.vertices.map((v) => v.bulge)).toEqual([1, 0, 0]);
    expect(pl.vertices.map((v) => [v.x, v.y])).toEqual([[0, 0], [254, 0], [254, 254]]);
  });

  it('reads TEXT: insertion point, height, rotation, codes; justification converted to bottom-left', () => {
    const text = (...extra: string[]) => ['0', 'TEXT', '8', '0', '10', '1', '20', '2', '40', '5', '1', 'Diel', ...extra];
    const body = [
      ...text('50', '90'),
      ...text('72', '2', '11', '100', '21', '50'), // right, baseline
      ...text('72', '1', '73', '2', '11', '100', '21', '50'), // center, middle
      ...text('72', '4', '11', '100', '21', '50'), // middle
      ...text('73', '3', '11', '100', '21', '50'), // left, top
      ...text('72', '5', '11', '1', '21', '50'), // fit: direction from 10 to 11
      ...text('230', '-1'), // seen from behind: mirrored, but readable
      '0', 'TEXT', '8', '0', '10', '1', '20', '2', '40', '5', '1', '',
      '0', 'TEXT', '8', '0', '10', '1', '20', '2', '40', '5', '1', '%%uP\\U+00E1s%%u %%c5',
      '0', 'MTEXT', '8', '0', '10', '1', '20', '2', '40', '5', '1', 'x',
    ].join('\n');
    const r = readDxf(lwDxf(body), idSource());
    if (!r.ok) throw new Error('read');
    const w = textLength('Diel', 5);
    const got = r.data.snapshot.entities.map((e) => {
      if (e.kind !== 'text') throw new Error('kind');
      return [e.value, e.pos.x, e.pos.y, e.angle] as const;
    });
    const want = [
      ['Diel', 1, 2, Math.PI / 2],
      ['Diel', 100 - w, 50, 0],
      ['Diel', 100 - w / 2, 47.5, 0],
      ['Diel', 100 - w / 2, 47.5, 0],
      ['Diel', 100, 45, 0],
      ['Diel', 1, 2, Math.PI / 2],
      ['Diel', -1 - w, 2, 0],
      ['Pás Ø5', 1, 2, 0],
    ] as const;
    expect(got.map((g) => g[0])).toEqual(want.map((g) => g[0]));
    got.forEach((g, i) => [1, 2, 3].forEach((k) => expect(g[k] as number, `text ${i}, value ${k}`).toBeCloseTo(want[i]![k] as number, 9)));
    expect(r.data.degenerate).toEqual({ TEXT: 1 });
    expect(r.data.skipped).toEqual({ MTEXT: 1 });
  });

  const ALL = [
    '0', 'LINE', '8', '0', '10', '1', '20', '2', '11', '3', '21', '-4',
    '0', 'CIRCLE', '8', '0', '10', '1', '20', '2', '40', '0.5',
    '0', 'ARC', '8', '0', '10', '1', '20', '2', '40', '0.5', '50', '30', '51', '90', '230', '-1',
    '0', 'LWPOLYLINE', '8', '0', '90', '2', '70', '0', '10', '1', '20', '0', '42', '0.5', '10', '2', '20', '0',
    '0', 'POLYLINE', '8', '0', '66', '1', '70', '0', '0', 'VERTEX', '10', '0', '20', '0', '42', '1',
    '0', 'VERTEX', '10', '2', '20', '1', '0', 'SEQEND',
    '0', 'TEXT', '8', '0', '10', '1', '20', '2', '40', '0.1', '50', '90', '1', 'Diel',
    '0', 'TEXT', '8', '0', '10', '1', '20', '2', '40', '0.1', '1', 'Diel', '72', '2', '11', '5', '21', '6',
    '0', 'DIMENSION', '8', '0', '70', '0', '10', '0', '20', '3', '11', '1', '21', '3', '13', '0', '23', '0', '14', '2', '24', '0',
    '0', 'DIMENSION', '8', '0', '70', '4', '10', '0', '20', '0', '11', '3', '21', '3', '15', '2', '25', '0',
  ].join('\n');
  const readUnits = (code: string | null) => {
    const r = readDxf(lwDxf(ALL, code === null ? '' : `9\n$INSUNITS\n70\n${code}`), idSource());
    if (!r.ok) throw new Error('read');
    return r.data;
  };

  it('converts lengths to mm by $INSUNITS; angles and bulges stay', () => {
    const mm = readUnits(null).snapshot.entities;
    expect(mm).toHaveLength(9);
    for (const [code, factor] of [['1', 25.4], [' 5 ', 10], ['6', 1000], ['2', 304.8], ['13', 0.001]] as const) {
      const { snapshot, units, degenerate, skipped } = readUnits(code);
      expect(units).toEqual({ code: Number(code), factor });
      expect([degenerate, skipped]).toEqual([{}, {}]);
      snapshot.entities.forEach((e, i) => {
        const want = scaleShape(mm[i]!, vec(0, 0), factor);
        expectSameShape({ ...want, id: '', layerId: '' } as Entity, e);
      });
    }
    // A dimension of 2 inches shows millimetres.
    const dim = readUnits('1').snapshot.entities[7]!;
    expect(dim.kind === 'dimension' && dimensionText(dim)).toBe('50,8');
  });

  it('no units, unitless, mm: taken as mm; unknown code: taken as mm and reported', () => {
    const plain = readUnits(null);
    expect(plain.units).toBeNull();
    for (const code of ['0', '4', 'x']) expect(readUnits(code)).toEqual(plain);
    expect(readUnits('99')).toEqual({ ...plain, units: { code: 99, factor: null } });
    expect(readUnits('-1').units).toEqual({ code: -1, factor: null });
  });

  it('the zero-length limit applies to the size in mm', () => {
    const body = ['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '0.0000005', '21', '0'].join('\n');
    const count = (code: number) => {
      const r = readDxf(lwDxf(body, `9\n$INSUNITS\n70\n${code}`), idSource());
      return r.ok && r.data.snapshot.entities.length;
    };
    expect(count(4)).toBe(0);
    expect(count(6)).toBe(1); // 0.0005 mm
  });

  it('mirrors OCS entities with extrusion (0,0,-1)', () => {
    const body = ['0', 'ARC', '8', '0', '10', '5', '20', '0', '40', '2', '50', '0', '51', '90', '230', '-1',
      '0', 'LWPOLYLINE', '8', '0', '90', '2', '70', '0', '10', '1', '20', '0', '42', '0.5', '10', '2', '20', '0', '230', '-1'].join('\n');
    const r = readDxf(lwDxf(body), idSource());
    if (!r.ok) throw new Error('read');
    const [arc, pl] = r.data.snapshot.entities;
    expect(arc).toMatchObject({ kind: 'arc', center: { x: -5, y: 0 } });
    if (arc?.kind !== 'arc' || pl?.kind !== 'polyline') throw new Error('kinds');
    expect(arc.start).toBeCloseTo(Math.PI / 2, 12);
    expect(arc.end).toBeCloseTo(Math.PI, 12);
    expect(pl.vertices[0]).toEqual({ x: -1, y: 0, bulge: -0.5 });
  });

  it('skips 3D polylines, meshes, tilted extrusions and unsupported dimension types', () => {
    const body = ['0', 'POLYLINE', '8', '0', '66', '1', '70', '8', '0', 'VERTEX', '10', '0', '20', '0', '0', 'SEQEND',
      '0', 'CIRCLE', '8', '0', '10', '0', '20', '0', '40', '1', '210', '1', '230', '0',
      '0', 'DIMENSION', '8', '0', '70', '2', '10', '0', '20', '0'].join('\n');
    const r = readDxf(lwDxf(body), idSource());
    if (!r.ok) throw new Error('read');
    expect(r.data.skipped).toEqual({ POLYLINE: 1, CIRCLE: 1, DIMENSION: 1 });
  });

  it('every entity is imported or listed with its type: the sum matches the file', () => {
    const e = (type: string, ...rest: string[]) => ['0', type, '8', '0', ...rest];
    const body = [
      ...e('LINE', '10', '0', '20', '0', '11', '5', '21', '0'),
      ...e('LINE', '10', '1', '20', '1', '11', '1', '21', '1'), // zero length
      ...e('LINE', '10', '1', '20', '1'), // damaged: no end point
      ...e('POLYLINE', '66', '1', '70', '0'), ...e('VERTEX', '10', '0', '20', '0'), ...e('VERTEX', '10', '1', '20', '0'), ...e('SEQEND'),
      ...e('POLYLINE', '66', '1', '70', '8'), ...e('VERTEX', '10', '0', '20', '0'), ...e('SEQEND'), // 3D
      ...e('POLYLINE', '66', '1', '70', '0'), ...e('SEQEND'), // no vertices
      ...e('VERTEX', '10', '0', '20', '0'), ...e('SEQEND'), // belong to nothing
      ...e('INSERT', '2', 'BLOK', '66', '1'), ...e('ATTRIB', '1', 'a'), ...e('ATTRIB', '1', 'b'), ...e('SEQEND'),
      ...e('INSERT', '2', 'BLOK'), ...e('ATTRIB', '1', 'c'), // attributes not announced by group 66
      ...e('SPLINE'), ...e('ELLIPSE'), ...e('SPLINE'), ...e('acad_proxy_entity'),
      ...e('VIEWPORT', '67', '1'),
      ...e('LINE', '67', '1', '10', '0', '20', '0', '11', '5', '21', '0'),
      ...e('POLYLINE', '66', '1', '67', '1'), ...e('VERTEX', '67', '1', '10', '0', '20', '0'), ...e('SEQEND', '67', '1'),
    ].join('\n');
    const r = readDxf(lwDxf(body), idSource());
    if (!r.ok) throw new Error('read');
    const { snapshot, skipped, degenerate, paperSpace, total } = r.data;
    expect(snapshot.entities.map((x) => x.kind)).toEqual(['line', 'polyline']);
    expect(degenerate).toEqual({ LINE: 1, POLYLINE: 1 });
    expect(skipped).toEqual({ LINE: 1, POLYLINE: 1, VERTEX: 1, SEQEND: 1, INSERT: 2, ATTRIB: 1, SPLINE: 2, ELLIPSE: 1, ACAD_PROXY_ENTITY: 1 });
    expect(paperSpace).toEqual({ VIEWPORT: 1, LINE: 1, POLYLINE: 1 });
    expect(total).toBe(18);
    const sum = [skipped, degenerate, paperSpace].flatMap((x) => Object.values(x)).reduce((a, b) => a + b, snapshot.entities.length);
    expect(sum).toBe(total);
  });

  it('an empty ENTITIES section: nothing imported, nothing listed', () => {
    const r = readDxf(lwDxf(''), idSource());
    if (!r.ok) throw new Error('read');
    expect(r.data).toMatchObject({ total: 0, skipped: {}, degenerate: {}, paperSpace: {} });
  });

  it('reports binary, malformed and section-less files', () => {
    expect(readDxf('AutoCAD Binary DXF\r\n\x1a\x00', idSource())).toEqual({ ok: false, error: 'binary' });
    expect(readDxf('hello\nworld\n', idSource())).toEqual({ ok: false, error: 'malformed' });
    expect(readDxf('0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF\n', idSource())).toEqual({ ok: false, error: 'noEntities' });
    expect(readDxf('', idSource())).toEqual({ ok: false, error: 'malformed' });
  });
});

/** DXF_SAMPLE_OUT=path npx vitest run src/io/dxf → sample for scripts/verify-dxf.py (ezdxf, LibreCAD). */
describe.runIf(!!process.env.DXF_SAMPLE_OUT)('sample export for external verification', () => {
  it('writes the sample', () => {
    writeFileSync(process.env.DXF_SAMPLE_OUT!, writeDxf(doc), 'ascii');
  });
});
