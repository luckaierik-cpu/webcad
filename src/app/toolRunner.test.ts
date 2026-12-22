import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcMidPoint, arcStartPoint } from '../geometry/arc';
import { chainShapes } from '../geometry/chain';
import { dimensionText } from '../geometry/dimension';
import { isCurve } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { AddLayer, SetCurrentLayer } from '../commands/layerCommands';
import type { Entity } from '../model/entities';
import { readDxf } from '../io/dxf/reader';
import { writeDxf } from '../io/dxf/writer';
import { sk } from '../i18n/sk';
import { setup, tick } from './testutil';
import { formatPrompt, matchOption } from './toolRunner';

describe('formatPrompt / matchOption', () => {
  it('formats options AutoCAD-style', () => {
    expect(formatPrompt('Ďalší bod', [{ key: 'u', label: 'Späť' }])).toBe('Ďalší bod alebo [Späť]:');
    expect(formatPrompt('Prvý bod:')).toBe('Prvý bod:');
  });
  it('matches label, shortcut letter and aliases without diacritics', () => {
    const opts = [
      { key: 'close', label: 'Zavrieť', aliases: ['C'] },
      { key: 'undo', label: 'Späť', aliases: ['U'] },
    ];
    expect(matchOption('z', opts)?.key).toBe('close');
    expect(matchOption('spat', opts)?.key).toBe('undo');
    expect(matchOption('U', opts)?.key).toBe('undo');
    expect(matchOption('x', opts)).toBeUndefined();
  });
});

describe('ToolRunner commands', () => {
  it('rectangle with relative coordinates @100,50 (acceptance scenario)', async () => {
    const { type, entities } = setup();
    await type('OBDLZNIK', '0,0', '@100,50');
    const [e] = entities();
    expect(e?.kind).toBe('polyline');
    if (e?.kind !== 'polyline') return;
    expect(e.closed).toBe(true);
    expect(e.vertices.map((v) => [v.x, v.y])).toEqual([
      [0, 0],
      [100, 0],
      [100, 50],
      [0, 50],
    ]);
  });
  it('aliases with diacritics and English names', async () => {
    const s1 = setup();
    await s1.type('obdĺžnik', '10,10', '@5,5');
    expect(s1.entities()).toHaveLength(1);
    const s2 = setup();
    await s2.type('REC', '0,0', '1,1');
    expect(s2.entities()).toHaveLength(1);
  });
  it('line chain with polar input, undo option and close', async () => {
    const { type, entities, runner } = setup();
    await type('L', '0,0', '@10<0', '@10<90', '@5,5', 'S', 'Z');
    const lines = entities();
    expect(lines).toHaveLength(3);
    const last = lines[2]!;
    expect(last.kind).toBe('line');
    if (last.kind === 'line') {
      expect(last.p1.x).toBeCloseTo(10);
      expect(last.p1.y).toBeCloseTo(10);
      expect(last.p2).toEqual(vec(0, 0));
    }
    expect(runner.activeTool).toBeNull();
  });
  it('Enter ends LINE; Enter at command prompt repeats last command', async () => {
    const { type, runner } = setup();
    await type('CIARA', '0,0', '1,0', '');
    expect(runner.activeTool).toBeNull();
    await type('');
    expect(runner.activeTool?.id).toBe('line');
  });
  it('pline: open on Enter, closed with Zavrieť, Esc keeps drawn segments', async () => {
    const s = setup();
    await s.type('PL', '0,0', '10,0', '10,10', '');
    await s.type('LOMENA', '0,0', '10,0', '10,10', 'Z');
    await s.type('PLINE', '0,0', '5,0', '5,5');
    s.runner.cancel();
    await tick();
    const pls = s.entities();
    expect(pls.map((e) => (e.kind === 'polyline' ? [e.vertices.length, e.closed] : null))).toEqual([
      [3, false],
      [3, true],
      [3, false],
    ]);
    expect(s.messages).toContain('*Zrušené*');
  });
  it('circle by radius, by diameter and by picked point', async () => {
    const s = setup();
    await s.type('C', '0,0', '5');
    await s.type('KRUZNICA', '0,0', 'P', '20');
    await s.type('CIRCLE', '0,0');
    s.runner.submitPoint(vec(3, 4));
    await tick();
    expect(s.entities().map((e) => (e.kind === 'circle' ? e.r : 0))).toEqual([5, 10, 5]);
  });
  it('rejects zero/negative radius and invalid input', async () => {
    const s = setup();
    await s.type('C', '0,0', '-1', 'abc', '2');
    expect(s.entities()).toHaveLength(1);
    expect(s.messages.some((m) => m.startsWith('Neplatný'))).toBe(true);
  });
  it('arc by 3 points and by start-center-end', async () => {
    const s = setup();
    await s.type('A', '10,0', '0,10', '-10,0');
    await s.type('OBLUK', '10,0', 'S', '0,0', '0,10');
    const [a1, a2] = s.entities();
    expect(a1?.kind).toBe('arc');
    if (a1?.kind === 'arc') expect(arcMidPoint(a1).y).toBeCloseTo(10);
    if (a2?.kind === 'arc') {
      expect(arcStartPoint(a2).x).toBeCloseTo(10);
      expect(arcEndPoint(a2).y).toBeCloseTo(10);
    }
  });
  it('arc rejects collinear points but continues', async () => {
    const s = setup();
    await s.type('A', '0,0', '1,0', '2,0', '1,1');
    expect(s.entities()).toHaveLength(1);
  });
  it('direct distance entry uses cursor direction', async () => {
    const s = setup();
    await s.type('L', '0,0');
    s.runner.cursor = vec(0, 3);
    await s.type('25', '');
    const [l] = s.entities();
    if (l?.kind === 'line') expect(l.p2).toEqual(vec(0, 25));
  });
  it('instant commands and unknown command', async () => {
    const s = setup();
    await s.type('ORTO', 'spat', 'xyz');
    expect(s.instants).toEqual(['ortho', 'undo']);
    expect(s.messages.at(-1)).toContain('xyz');
  });
  it('zoom options', async () => {
    const s = setup();
    await s.type('Z', 'R');
    await s.type('ZOOM', '0,0', '10,10');
    expect(s.zooms).toEqual(['extents', 'window']);
  });
  it('starting a new tool cancels the active one cleanly', async () => {
    const s = setup();
    await s.type('L', '0,0');
    await s.type();
    s.runner.start((await import('../tools/draw')).circleTool);
    await tick();
    expect(s.runner.activeTool?.id).toBe('circle');
    await s.type('0,0', '1');
    expect(s.entities()).toHaveLength(1);
  });
  it('undo of drawn entity via stack', async () => {
    const s = setup();
    await s.type('REC', '0,0', '@100,50');
    s.undoStack.undo();
    expect(s.entities()).toHaveLength(0);
    s.undoStack.redo();
    expect(s.entities()).toHaveLength(1);
  });
});

describe('modify tools (scripted)', () => {
  /** Draws lines through the command line and returns their ids. */
  async function lines(t: ReturnType<typeof setup>, ...segs: [string, string][]) {
    for (const [a, b] of segs) await t.type('CIARA', a, b, '');
    return t.entities().map((e) => e.id);
  }

  it('ZMAZAT uses the selection gathered at the prompt; Enter confirms', async () => {
    const t = setup();
    const [a, b] = await lines(t, ['0,0', '10,0'], ['0,5', '10,5']);
    await t.type('ZMAZAT');
    expect(t.runner.pendingKind).toBe('selection');
    t.selection.current = [a!];
    await t.type('');
    expect(t.entities().map((e) => e.id)).toEqual([b]);
    t.undoStack.undo();
    expect(t.entities()).toHaveLength(2);
  });

  it('pre-selection is used immediately (no prompt)', async () => {
    const t = setup();
    const ids = await lines(t, ['0,0', '10,0'], ['0,5', '10,5']);
    t.selection.pre = ids;
    await t.type('E');
    expect(t.entities()).toHaveLength(0);
  });

  it('Enter with an empty selection ends the command', async () => {
    const t = setup();
    await lines(t, ['0,0', '10,0']);
    await t.type('ZMAZAT', '');
    expect(t.runner.activeTool).toBeNull();
    expect(t.entities()).toHaveLength(1);
  });

  it('POSUN keeps ids and moves by base → second point; highlight is cleared afterwards', async () => {
    const t = setup();
    const [a] = await lines(t, ['0,0', '10,0']);
    t.selection.pre = [a!];
    await t.type('POSUN', '0,0');
    expect(t.highlighted()).toEqual([a]);
    await t.type('@5,5');
    const [e] = t.entities();
    expect(e).toMatchObject({ id: a, kind: 'line', p1: { x: 5, y: 5 }, p2: { x: 15, y: 5 } });
    expect(t.highlighted()).toEqual([]);
  });

  it('KOPIA repeats until Enter', async () => {
    const t = setup();
    const [a] = await lines(t, ['0,0', '10,0']);
    t.selection.pre = [a!];
    await t.type('CO', '0,0', '0,10', '0,20', '');
    expect(t.entities()).toHaveLength(3);
    expect(t.runner.activeTool).toBeNull();
  });

  it('OTOC with a typed angle in degrees', async () => {
    const t = setup();
    const [a] = await lines(t, ['0,0', '10,0']);
    t.selection.pre = [a!];
    await t.type('OTOC', '0,0', '90');
    const e = t.entities()[0]!;
    if (e.kind !== 'line') throw new Error();
    expect(e.p2.x).toBeCloseTo(0, 9);
    expect(e.p2.y).toBeCloseTo(10, 9);
  });

  it('ZRKADLI keeps the source by default (Enter = Nie) and erases it with Áno', async () => {
    const t = setup();
    const [a] = await lines(t, ['1,0', '5,0']);
    t.selection.pre = [a!];
    await t.type('ZRKADLI', '0,-5', '0,5', '');
    expect(t.entities()).toHaveLength(2);
    t.selection.pre = [a!];
    await t.type('MI', '0,-5', '0,5', 'A');
    expect(t.entities()).toHaveLength(2); // source replaced by its mirror image
    expect(t.entities().find((e) => e.id === a)).toMatchObject({ p1: { x: -1, y: 0 } });
  });

  it('ODSAD: distance, object, side; the distance is remembered', async () => {
    const t = setup();
    const [a] = await lines(t, ['0,0', '10,0']);
    await t.type('ODSAD', '2');
    await t.pickEntity(a!, 5, 0);
    await t.type('5,1', '');
    const off = t.entities().find((e) => e.id !== a);
    expect(off).toMatchObject({ kind: 'line', p1: { x: 0, y: 2 }, p2: { x: 10, y: 2 } });
    expect(t.vars.offsetDist).toBe(2);
  });

  it('ODSAD of a circle inward by more than its radius reports an error and adds nothing', async () => {
    const t = setup();
    await t.type('KRUZNICA', '0,0', '3');
    const [c] = t.entities();
    await t.type('O', '5');
    await t.pickEntity(c!.id, 3, 0);
    await t.type('0.5,0');
    expect(t.entities()).toHaveLength(1);
    expect(t.messages.at(-1)).toMatch(/Odsadenie nie je možné/);
  });

  it('ORIEZNI cuts at the picked side and supports Späť', async () => {
    const t = setup();
    const [h] = await lines(t, ['0,0', '10,0'], ['5,-5', '5,5']);
    await t.type('ORIEZNI');
    await t.pickEntity(h!, 8, 0);
    expect(t.entities().some((e) => e.kind === 'line' && e.p1.x === 0 && e.p2.x === 5)).toBe(true);
    await t.type('S'); // Späť
    expect(t.entities().find((e) => e.id === h)).toBeDefined();
    await t.type('');
    expect(t.runner.activeTool).toBeNull();
  });

  it('PREDLZ extends to the boundary', async () => {
    const t = setup();
    const [l] = await lines(t, ['0,0', '5,0'], ['8,-5', '8,5']);
    await t.type('PREDLZ');
    await t.pickEntity(l!, 4, 0);
    await t.type('');
    expect(t.entities().find((e) => e.id === l)).toMatchObject({ p2: { x: 8, y: 0 } });
  });

  it('ZAOBLI R5 on a rectangle via Polomer + Lomená čiara (acceptance scenario)', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const [r] = t.entities();
    await t.type('ZAOBLI', 'R', '5', 'P');
    await t.pickEntity(r!.id, 50, 0);
    const e = t.entities()[0]!;
    if (e.kind !== 'polyline') throw new Error();
    expect(e.vertices).toHaveLength(8);
    expect(e.vertices.filter((v) => v.bulge !== 0)).toHaveLength(4);
    expect(t.vars.filletRadius).toBe(5);
    expect(t.messages.at(-1)).toBe('Zaoblené rohy: 4');
  });

  it('ZAOBLI two lines with R0 makes a sharp corner (one undo step)', async () => {
    const t = setup();
    const [a, b] = await lines(t, ['0,0', '8,0'], ['10,2', '10,10']);
    await t.type('F');
    await t.pickEntity(a!, 2, 0);
    await t.pickEntity(b!, 10, 8);
    expect(t.entities().find((e) => e.id === a)).toMatchObject({ p2: { x: 10, y: 0 } });
    expect(t.entities().find((e) => e.id === b)).toMatchObject({ p1: { x: 10, y: 0 } });
    t.undoStack.undo();
    expect(t.entities().find((e) => e.id === a)).toMatchObject({ p2: { x: 8, y: 0 } });
  });

  it('ZAOBLI two parallel lines adds a semicircle', async () => {
    const t = setup();
    const [a, b] = await lines(t, ['0,0', '10,0'], ['0,4', '10,4']);
    await t.type('F');
    await t.pickEntity(a!, 9, 0);
    await t.pickEntity(b!, 9, 4);
    const arc = t.entities().find((e) => e.kind === 'arc');
    expect(arc).toMatchObject({ r: 2, center: { x: 10, y: 2 } });
  });

  it('ZAOBLI adjacent segments of one polyline rounds the shared vertex', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const [r] = t.entities();
    t.vars.filletRadius = 5;
    await t.type('F');
    await t.pickEntity(r!.id, 50, 0);
    await t.pickEntity(r!.id, 100, 25);
    const e = t.entities()[0]!;
    if (e.kind !== 'polyline') throw new Error();
    expect(e.vertices).toHaveLength(5);
  });

  it('ZAOBLI P rounds the remaining corners of a rectangle with one rounded corner', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const [r] = t.entities();
    t.vars.filletRadius = 5;
    await t.type('F');
    await t.pickEntity(r!.id, 50, 0);
    await t.pickEntity(r!.id, 100, 25);
    await t.type('F', 'P');
    await t.pickEntity(r!.id, 0, 25);
    const e = t.entities()[0]!;
    if (e.kind !== 'polyline') throw new Error();
    expect(e.vertices).toHaveLength(8);
    expect(e.vertices.filter((v) => v.bulge !== 0)).toHaveLength(4);
    expect(t.messages.at(-1)).toBe('Zaoblené rohy: 3');
    // Again: every corner is rounded now.
    await t.type('F', 'P');
    await t.pickEntity(r!.id, 0, 25);
    expect(t.messages.at(-1)).toMatch(/^Nie je čo zaobliť: .*už zaoblené/);
  });

  it('ZAOBLI P with radius 0 says there is nothing to round', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const [r] = t.entities();
    await t.type('F', 'P');
    await t.pickEntity(r!.id, 0, 25);
    expect(t.messages.at(-1)).toMatch(/Polomer je 0/);
    expect((t.entities()[0] as { readonly vertices: readonly unknown[] }).vertices).toHaveLength(4);
  });

  it('ZAOBLI a line with a circle reports unsupported', async () => {
    const t = setup();
    const [a] = await lines(t, ['0,0', '10,0']);
    await t.type('KRUZNICA', '20,0', '3');
    const c = t.entities().find((e) => e.kind === 'circle')!;
    await t.type('F');
    await t.pickEntity(a!, 5, 0);
    await t.pickEntity(c.id, 23, 0);
    expect(t.messages.at(-1)).toMatch(/nemožno zaobliť/);
  });

  it('getDistance without a base takes two points', async () => {
    const t = setup();
    await t.type('ZAOBLI', 'R', '0,0', '3,4');
    expect(t.vars.filletRadius).toBe(5);
  });

  it('VRSTVA is an instant command', async () => {
    const t = setup();
    await t.type('LA');
    expect(t.instants).toEqual(['layers']);
  });
});

describe('MIERKA / SCALE (scripted)', () => {
  async function oneLine(t: ReturnType<typeof setup>) {
    await t.type('CIARA', '0,0', '10,0', '');
    const [e] = t.entities();
    t.selection.pre = [e!.id];
    return e!.id;
  }
  const lineOf = (t: ReturnType<typeof setup>) => {
    const e = t.entities()[0]!;
    if (e.kind !== 'line') throw new Error('not a line');
    return e;
  };

  it('scales by a typed factor around the base point, keeps ids, undo/redo', async () => {
    const t = setup();
    const id = await oneLine(t);
    await t.type('MIERKA', '5,0', '2');
    const e = lineOf(t);
    expect(e.id).toBe(id);
    expect(e.p1).toEqual({ x: -5, y: 0 });
    expect(e.p2).toEqual({ x: 15, y: 0 });
    expect(t.runner.activeTool).toBeNull();
    t.undoStack.undo();
    expect(lineOf(t).p2).toEqual({ x: 10, y: 0 });
    t.undoStack.redo();
    expect(lineOf(t).p2).toEqual({ x: 15, y: 0 });
  });

  it('English alias SCALE and short SC', async () => {
    for (const name of ['SCALE', 'SC']) {
      const t = setup();
      await oneLine(t);
      await t.type(name, '0,0', '3');
      expect(lineOf(t).p2).toEqual({ x: 30, y: 0 });
    }
  });

  it('factor 0 and negative factors are rejected with a message; the prompt stays', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', '0');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidScale);
    expect(t.runner.pendingKind).toBe('distance');
    await t.type('-2');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidScale);
    expect(lineOf(t).p2).toEqual({ x: 10, y: 0 });
    await t.type('0.5');
    expect(lineOf(t).p2).toEqual({ x: 5, y: 0 });
  });

  it('a picked point gives the factor as its distance from the base point', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', '0,4');
    expect(lineOf(t).p2).toEqual({ x: 40, y: 0 });
  });

  it('a pick on the base point (factor 0) is rejected', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '1,1', '1,1');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidScale);
    expect(t.runner.pendingKind).toBe('distance');
  });

  it('Reference: typed reference length and new length', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', 'R', '10', '25');
    expect(lineOf(t).p2).toEqual({ x: 25, y: 0 });
    expect(t.undoStack.undo()).not.toBeNull();
    expect(lineOf(t).p2).toEqual({ x: 10, y: 0 });
  });

  it('Reference: two picked points and a new length picked from the base point', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', 'R', '0,0', '10,0', '30,0');
    expect(lineOf(t).p2).toEqual({ x: 30, y: 0 });
  });

  it('Reference: Enter takes reference length 1', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', 'R', '', '2');
    expect(lineOf(t).p2).toEqual({ x: 20, y: 0 });
  });

  it('Reference: zero or negative reference / new length is rejected and asked again', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', 'R', '0');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidDistance);
    await t.type('-5');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidDistance);
    await t.type('5', '0');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidDistance);
    await t.type('-1');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidDistance);
    expect(lineOf(t).p2).toEqual({ x: 10, y: 0 });
    await t.type('15');
    expect(lineOf(t).p2).toEqual({ x: 30, y: 0 });
  });

  it('Enter at the factor prompt ends without a change; nothing to scale ends too', async () => {
    const t = setup();
    await oneLine(t);
    await t.type('MIERKA', '0,0', '');
    expect(t.runner.activeTool).toBeNull();
    expect(lineOf(t).p2).toEqual({ x: 10, y: 0 });
    await t.type('MIERKA', '');
    expect(t.runner.activeTool).toBeNull();
  });

  it('scales circles, arcs, polylines and dimensions in one step (one undo)', async () => {
    const t = setup();
    await t.type('KRUZNICA', '10,0', '2');
    await t.type('OBDLZNIK', '0,0', '4,2');
    t.selection.pre = t.entities().map((e) => e.id);
    await t.type('MIERKA', '0,0', '2');
    const [c, r] = t.entities();
    expect(c).toMatchObject({ kind: 'circle', center: { x: 20, y: 0 }, r: 4 });
    expect(r?.kind).toBe('polyline');
    if (r?.kind !== 'polyline') throw new Error();
    expect(r.vertices.map((v) => [v.x, v.y])).toContainEqual([8, 4]);
    t.undoStack.undo();
    expect(t.entities()[0]).toMatchObject({ r: 2 });
  });
});

describe('POLE / ARRAY (scripted)', () => {
  /** One circle r 1 at (10, 0), preselected. */
  async function oneCircle(t: ReturnType<typeof setup>) {
    await t.type('KRUZNICA', '10,0', '1');
    t.selection.pre = [t.entities()[0]!.id];
  }
  const centers = (t: ReturnType<typeof setup>) =>
    t.entities().map((e) => {
      if (e.kind !== 'circle') throw new Error('not a circle');
      return [Math.round(e.center.x * 1e6) / 1e6 + 0, Math.round(e.center.y * 1e6) / 1e6 + 0];
    });

  it('rectangular (Enter = default): 2 rows, 3 columns; one undo step, redo', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', '', '2', '3', '20', '15');
    const all = [[10, 0], [25, 0], [40, 0], [10, 20], [25, 20], [40, 20]];
    expect(centers(t)).toEqual(all);
    expect(new Set(t.entities().map((e) => e.id)).size).toBe(6);
    expect(t.messages.at(-1)).toBe(sk.messages.arrayDone(6, 5));
    expect(t.runner.activeTool).toBeNull();
    t.undoStack.undo();
    expect(centers(t)).toEqual([[10, 0]]);
    t.undoStack.redo();
    expect(centers(t)).toEqual(all);
  });

  it('names ARRAY and AR; options by Slovak and English letters', async () => {
    for (const [name, opt] of [['ARRAY', 'O'], ['AR', 'R'], ['pole', 'Obdĺžnikové']] as const) {
      const t = setup();
      await oneCircle(t);
      await t.type(name, opt, '1', '2', '5');
      expect(centers(t)).toEqual([[10, 0], [15, 0]]);
    }
    for (const opt of ['K', 'P']) {
      const t = setup();
      await oneCircle(t);
      await t.type('POLE', opt, '0,0', '2', '');
      expect(centers(t)).toEqual([[10, 0], [-10, 0]]);
    }
  });

  it('one row asks only for the column spacing, one column only for the row spacing; negative = left / down', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'O', '', '2');
    expect(t.runner.promptText).toBe(formatPrompt(sk.prompts.arrayColumnSpacing));
    await t.type('-4');
    expect(centers(t)).toEqual([[10, 0], [6, 0]]);
    t.selection.pre = [t.entities()[0]!.id];
    await t.type('POLE', 'O', '2', '', '-3');
    expect(centers(t).at(-1)).toEqual([10, -3]);
  });

  it('spacing from two picked points', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'O', '1', '2', '0,0', '3,4');
    expect(centers(t)).toEqual([[10, 0], [15, 0]]);
  });

  it('count 1: message, nothing changes, no undo step', async () => {
    const t = setup();
    await oneCircle(t);
    const id = t.entities()[0]!.id;
    for (const inputs of [['O', '1', '1'], ['O', '', ''], ['K', '0,0', '1']]) {
      t.selection.pre = [id];
      await t.type('POLE', ...inputs);
      expect(t.messages.at(-1)).toBe(sk.messages.arrayOnlyOne);
      expect(t.runner.activeTool).toBeNull();
    }
    expect(t.entities()).toHaveLength(1);
    t.undoStack.undo(); // the circle itself: the array added no step
    expect(t.entities()).toHaveLength(0);
  });

  it('counts 0, negative and fractional are rejected and asked again; points are not counts', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'O');
    for (const bad of ['0', '-3', '2.5']) {
      await t.type(bad);
      expect(t.messages.at(-1)).toBe(sk.messages.arrayCountInvalid);
    }
    await t.type('5,5');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidInput);
    t.runner.submitPoint(vec(3, 4));
    await tick();
    expect(t.runner.promptText).toBe(formatPrompt(sk.prompts.arrayRows));
  });

  it('too many objects are rejected (rows × columns × selected objects)', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'O', '100000');
    expect(t.messages.at(-1)).toBe(sk.messages.arrayTooMany(10_000));
    await t.type('100', '101');
    expect(t.messages.at(-1)).toBe(sk.messages.arrayTooMany(100));
    await t.type('2', '0');
    expect(t.messages.at(-1)).toBe(sk.messages.arrayZeroSpacing);
    expect(t.entities()).toHaveLength(1);
    await t.type('5', '5');
    expect(t.entities()).toHaveLength(200);
  });

  it('polar: 4 items over 360° around the center, one undo step', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'K', '0,0', '4', '360');
    expect(centers(t)).toEqual([[10, 0], [0, 10], [-10, 0], [0, -10]]);
    t.undoStack.undo();
    expect(centers(t)).toEqual([[10, 0]]);
  });

  it('polar: partial, negative (clockwise) and picked angle; objects rotate', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'K', '0,0', '3', '-180');
    expect(centers(t)).toEqual([[10, 0], [0, -10], [-10, 0]]);
    const u = setup();
    await u.type('CIARA', '5,0', '10,0', '');
    u.selection.pre = [u.entities()[0]!.id];
    await u.type('POLE', 'K', '0,0', '2');
    u.runner.submitPoint(vec(0, 7)); // direction 90°
    await tick();
    const e = u.entities()[1]!;
    if (e.kind !== 'line') throw new Error();
    expect(e.p1.x).toBeCloseTo(0, 9);
    expect(e.p1.y).toBeCloseTo(5, 9);
    expect(e.p2.y).toBeCloseTo(10, 9);
  });

  it('polar: angle 0 and over 360° are rejected and asked again', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'K', '0,0', '3');
    for (const bad of ['0', '400', '-361']) {
      await t.type(bad);
      expect(t.messages.at(-1)).toBe(sk.messages.arrayAngleInvalid);
    }
    await t.type('90');
    expect(t.entities()).toHaveLength(3);
  });

  it('polar preview: the copies for the angle under the cursor', async () => {
    const t = setup();
    await oneCircle(t);
    await t.type('POLE', 'K', '0,0', '3');
    expect(t.runner.preview(vec(0, 5)).filter((s) => s.kind === 'circle')).toHaveLength(2);
    expect(t.runner.preview(vec(5, 0)).filter((s) => s.kind === 'circle')).toHaveLength(0);
  });

  it('copies stay on the layer of their source; Enter at a spacing and Esc change nothing', async () => {
    const t = setup();
    await oneCircle(t);
    const src = t.entities()[0]!;
    await t.type('POLE', 'O', '2', '2', '');
    expect(t.runner.activeTool).toBeNull();
    t.selection.pre = [src.id];
    await t.type('POLE', 'O', '2');
    t.runner.cancel();
    await tick();
    expect(t.entities()).toHaveLength(1);
    t.undoStack.execute(new AddLayer({ id: 'L9', name: 'Iná', color: 1, visible: true, locked: false }));
    t.undoStack.execute(new SetCurrentLayer('L9'));
    t.selection.pre = [src.id];
    await t.type('POLE', 'O', '2', '1', '5');
    expect(t.entities().map((e) => e.layerId)).toEqual([src.layerId, src.layerId]);
  });
});

describe('ROZLOZ / EXPLODE and SPOJ / JOIN (scripted)', () => {
  type T = ReturnType<typeof setup>;
  const selectAll = (t: T) => {
    t.selection.pre = t.entities().map((e) => e.id);
  };
  const poly = (e: Entity | undefined) => {
    if (e?.kind !== 'polyline') throw new Error('not a polyline');
    return e;
  };
  /** Rectangle 100 × 50 with R5 corners (4 lines, 4 arcs). */
  async function roundedRect(t: T) {
    t.vars.filletRadius = 5;
    await t.type('OBDLZNIK', '0,0', '100,50', 'ZAOBLI', 'P');
    await t.pickEntity(t.entities()[0]!.id, 50, 0);
  }

  it('ROZLOZ: rectangle → 4 lines, one undo step, redo', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '100,50');
    selectAll(t);
    await t.type('ROZLOZ');
    expect(t.entities()).toMatchObject([
      { kind: 'line', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } },
      { kind: 'line', p1: { x: 100, y: 0 }, p2: { x: 100, y: 50 } },
      { kind: 'line', p1: { x: 100, y: 50 }, p2: { x: 0, y: 50 } },
      { kind: 'line', p1: { x: 0, y: 50 }, p2: { x: 0, y: 0 } },
    ]);
    expect(t.messages.at(-1)).toBe(sk.messages.exploded(1, 4));
    t.undoStack.undo();
    expect(t.entities().map((e) => e.kind)).toEqual(['polyline']);
    t.undoStack.redo();
    expect(t.entities()).toHaveLength(4);
  });

  it('ROZLOZ: arcs stay arcs; other objects are left alone and counted; EXPLODE and X', async () => {
    for (const name of ['EXPLODE', 'X']) {
      const t = setup();
      await roundedRect(t);
      await t.type('KRUZNICA', '50,25', '5');
      selectAll(t);
      await t.type(name);
      const kinds = t.entities().map((e) => e.kind);
      expect(kinds.filter((k) => k === 'line')).toHaveLength(4);
      expect(kinds.filter((k) => k === 'arc')).toHaveLength(4);
      expect(kinds.filter((k) => k === 'circle')).toHaveLength(1);
      expect(t.messages.at(-1)).toBe(sk.messages.explodeSkipped(1));
    }
  });

  it('ROZLOZ: nothing explodable changes nothing (no undo step)', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '');
    selectAll(t);
    await t.type('ROZLOZ');
    expect(t.messages.at(-1)).toBe(sk.messages.explodeSkipped(1));
    t.undoStack.undo(); // the line itself
    expect(t.entities()).toHaveLength(0);
  });

  it('ROZLOZ and SPOJ are inverse: rounded rectangle, also after a shuffled selection', async () => {
    const t = setup();
    await roundedRect(t);
    const original = poly(t.entities()[0]);
    selectAll(t);
    await t.type('ROZLOZ');
    const ids = t.entities().map((e) => e.id);
    t.selection.pre = [0, 5, 2, 7, 4, 1, 6, 3].map((i) => ids[i]!);
    await t.type('SPOJ');
    expect(t.entities()).toHaveLength(1);
    const back = poly(t.entities()[0]);
    expect(back.closed).toBe(true);
    expect(back.vertices).toHaveLength(8);
    back.vertices.forEach((v, i) => {
      expect(v.x).toBeCloseTo(original.vertices[i]!.x, 9);
      expect(v.y).toBeCloseTo(original.vertices[i]!.y, 9);
      expect(v.bulge).toBeCloseTo(original.vertices[i]!.bulge, 9);
    });
    expect(t.messages.at(-1)).toBe(sk.messages.joined(8, 1, 1));
    t.undoStack.undo();
    expect(t.entities()).toHaveLength(8);
    t.undoStack.redo();
    expect(t.entities()).toHaveLength(1);
  });

  it('SPOJ: opposite directions; the first selected object gives id and layer; JOIN and J', async () => {
    for (const name of ['JOIN', 'J']) {
      const t = setup();
      await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '20,5', '10,0', '');
      const [a, b] = t.entities();
      t.selection.pre = [b!.id, a!.id];
      await t.type(name);
      expect(t.entities()).toHaveLength(1);
      const p = poly(t.entities()[0]);
      expect(p.id).toBe(b!.id);
      expect(p.closed).toBe(false);
      expect(p.vertices.map((v) => [v.x, v.y])).toEqual([[20, 5], [10, 0], [0, 0]]);
    }
  });

  it('SPOJ: lines that do not meet stay as they are, with a message and no undo step', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '10.001,0', '20,0', '');
    const before = t.entities();
    selectAll(t);
    await t.type('SPOJ');
    expect(t.messages.at(-1)).toBe(sk.messages.joinNothing);
    expect(t.entities()).toEqual(before);
    t.undoStack.undo(); // the second line: the join added no step
    expect(t.entities()).toHaveLength(1);
  });

  it('SPOJ: joins what meets, reports the rest (separate line, circle)', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '10,10', '', 'CIARA', '50,0', '60,0', '', 'KRUZNICA', '0,0', '3');
    selectAll(t);
    await t.type('SPOJ');
    expect(t.entities().map((e) => e.kind).sort()).toEqual(['circle', 'line', 'polyline']);
    expect(t.messages.slice(-3)).toEqual([sk.messages.joined(2, 1, 0), sk.messages.joinSeparate(1), sk.messages.joinSkipped(1)]);
  });

  it('SPOJ Tolerancia: joins a gap up to the tolerance (in its middle), remembers it, one undo step', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '10.01,0', '20,0', '');
    await t.type('SPOJ');
    expect(t.runner.promptText).toBe('Vyberte objekty alebo [Tolerancia]:');
    t.selection.current = t.entities().map((e) => e.id);
    await t.type('T');
    expect(t.runner.promptText).toBe('Tolerancia – najväčšia medzera, ktorá sa spojí <0>:');
    await t.type('-1');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidTolerance);
    await t.type('0.01');
    // The selection made before the option is still there and is not confirmed by itself.
    expect(t.runner.pendingKind).toBe('selection');
    await t.type('');
    expect(t.entities()).toHaveLength(1);
    const p = poly(t.entities()[0]);
    expect(p.vertices).toHaveLength(3);
    expect(p.vertices[1]!.x).toBeCloseTo(10.005, 9);
    expect(t.messages).toContain(sk.messages.usedTolerance(0.01));
    t.undoStack.undo();
    expect(t.entities()).toHaveLength(2);
    // Remembered, also for a selection made before the command.
    selectAll(t);
    await t.type('SPOJ');
    expect(t.entities()).toHaveLength(1);
    t.undoStack.undo();
    // Back to exact: Enter keeps, 0 resets; a gap over the tolerance stays.
    await t.type('SPOJ', 'Tolerancia', '');
    expect(t.vars.joinTol).toBe(0.01);
    t.selection.current = t.entities().map((e) => e.id);
    await t.type('T', '0', '');
    expect(t.vars.joinTol).toBe(0);
    expect(t.entities()).toHaveLength(2);
    expect(t.messages.at(-1)).toBe(sk.messages.joinNothing);
  });

  it('SPOJ Tolerancia: 0.5 mm gap is over 0.4, texts are ignored; the option works by its button', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '10.5,0', '20,0', '', 'DT', '10,0', '', '', 'A');
    await t.type('SPOJ');
    t.selection.current = t.entities().map((e) => e.id);
    t.runner.submitOption('tolerance');
    await tick();
    await t.type('0.4', '');
    expect(t.entities()).toHaveLength(3);
    await t.type('SPOJ');
    t.selection.current = t.entities().map((e) => e.id);
    await t.type('T', '0.5', '');
    expect(t.entities().map((e) => e.kind).sort()).toEqual(['polyline', 'text']);
  });

  it('SPOJ: a branch is not guessed', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '10,0', '20,5', '', 'CIARA', '10,0', '20,-5', '');
    selectAll(t);
    await t.type('SPOJ');
    expect(t.entities()).toHaveLength(3);
    expect(t.messages.slice(-2)).toEqual([sk.messages.joinNothing, sk.messages.joinBranch(1)]);
  });

  it('SPOJ: an open polyline ending at its start is closed; Enter without a selection ends', async () => {
    const t = setup();
    await t.type('LOMENA', '0,0', '10,0', '0,10', '0,0', '');
    selectAll(t);
    await t.type('SPOJ');
    expect(poly(t.entities()[0])).toMatchObject({ closed: true });
    expect(poly(t.entities()[0]).vertices).toHaveLength(3);
    await t.type('SPOJ', '');
    expect(t.runner.activeTool).toBeNull();
  });

  it('SPOJ works on an exploded contour that went through DXF', async () => {
    const t = setup();
    await roundedRect(t);
    selectAll(t);
    await t.type('ROZLOZ');
    const r = readDxf(writeDxf(t.doc.snapshot()), { allocId: () => t.doc.allocId(), allocLayerId: () => t.doc.allocLayerId() });
    if (!r.ok) throw new Error('DXF not readable');
    const shapes = r.data.snapshot.entities.filter(isCurve);
    expect(shapes).toHaveLength(8);
    const { chains, branches } = chainShapes(shapes);
    expect(chains).toHaveLength(1);
    expect(chains[0]).toMatchObject({ closed: true });
    expect(branches).toEqual([]);
  });
});

describe('dimension tools (scripted)', () => {
  const dims = (t: ReturnType<typeof setup>) => t.entities().filter((e) => e.kind === 'dimension');

  it('KOTALIN: horizontal or vertical from the location; H/V force the direction', async () => {
    const t = setup();
    await t.type('KOTALIN', '0,0', '100,50', '50,-10');
    await t.type('DLI', '0,0', '100,50', '110,25');
    await t.type('DLI', '0,0', '100,50', 'V', '50,-10');
    expect(dims(t).map((d) => (d.kind === 'dimension' ? dimensionText(d) : ''))).toEqual(['100', '50', '50']);
    expect(dims(t)[0]).toMatchObject({ dimType: 'linear', rotation: 0, loc: { x: 50, y: -10 } });
    expect(t.messages).toContain('Kóta: 100');
  });

  it('KOTALIN: Enter at the first prompt, then a picked line or straight polyline segment', async () => {
    const t = setup();
    await t.type('CIARA', '10,10', '70,40', '');
    const l = t.entities()[0]!.id;
    await t.type('DLI', '');
    expect(t.runner.promptText).toBe('Vyberte úsečku na kótovanie:');
    await t.pickEntity(l!, 40, 25);
    expect(t.highlighted()).toEqual([l]);
    await t.type('40,0');
    // Rectangle: right side is vertical (location to the right), bottom side horizontal.
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const rect = t.entities().find((e) => e.kind === 'polyline')!;
    await t.type('DLI', '');
    await t.pickEntity(rect.id, 100, 20);
    await t.type('120,25');
    await t.type('DLI', '');
    await t.pickEntity(rect.id, 30, 0);
    await t.type('50,-10');
    expect(dims(t).map((d) => (d.kind === 'dimension' ? dimensionText(d) : ''))).toEqual(['60', '50', '100']);
    expect(dims(t)[0]).toMatchObject({ p1: { x: 10, y: 10 }, p2: { x: 70, y: 40 }, rotation: 0 });
    expect(dims(t)[1]).toMatchObject({ p1: { x: 100, y: 0 }, p2: { x: 100, y: 50 }, rotation: Math.PI / 2 });
    expect(t.highlighted()).toEqual([]);
  });

  it('KOTALIN select: an arc segment or a circle is refused with a message', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const rect = t.entities()[0]!;
    t.vars.filletRadius = 5;
    await t.type('F', 'P');
    await t.pickEntity(rect.id, 0, 25);
    await t.type('DLI', '');
    // Arc segment of the bottom-right corner.
    await t.pickEntity(rect.id, 95 + 5 * Math.SQRT1_2, 5 - 5 * Math.SQRT1_2);
    expect(t.messages.at(-1)).toMatch(/nie je priamy/);
    expect(t.runner.promptText).toBe('Vyberte úsečku na kótovanie:');
    await t.type('');
    expect(t.runner.activeTool).toBeNull();
  });

  it('KOTALIN refuses a zero measurement and keeps asking for the location', async () => {
    const t = setup();
    await t.type('DLI', '0,0', '0,10', 'H', '5,-5');
    expect(dims(t)).toHaveLength(0);
    expect(t.messages.at(-1)).toMatch(/hodnota je 0/);
    await t.type('V', '5,5');
    expect(dims(t)).toHaveLength(1);
  });

  it('KOTAZAR measures the true distance with a decimal comma', async () => {
    const t = setup();
    await t.type('DAL', '0,0', '7.5,10', '-5,5');
    const d = dims(t)[0]!;
    expect(d.kind === 'dimension' && dimensionText(d)).toBe('12,5');
  });

  it('KOTAPOL on a circle and KOTAPRIEM on an arc', async () => {
    const t = setup();
    await t.type('KRUZNICA', '0,0', '5');
    const c = t.entities()[0]!;
    await t.type('DRA');
    await t.pickEntity(c.id, 5, 0);
    await t.type('10,0');
    await t.type('OBLUK', '10,0', '0,10', '-10,0');
    const a = t.entities().find((e) => e.kind === 'arc')!;
    await t.type('DDI');
    await t.pickEntity(a.id, 0, 10);
    await t.type('0,20');
    expect(dims(t).map((d) => (d.kind === 'dimension' ? dimensionText(d) : ''))).toEqual(['R5', 'Ø20']);
  });

  it('acceptance: rectangle @100,50, fillet R5, dimension R5 on a polyline arc and the sides', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '0,0', '@100,50');
    const [r] = t.entities();
    await t.type('ZAOBLI', 'R', '5', 'P');
    await t.pickEntity(r!.id, 50, 0);
    await t.type('DLI', '0,0', '100,0', '50,-10');
    await t.type('DLI', '100,0', '100,50', '110,25');
    await t.type('KOTAPOL');
    // Bottom-right fillet arc: center (95,5), R5.
    await t.pickEntity(r!.id, 95 + 5 * Math.SQRT1_2, 5 - 5 * Math.SQRT1_2);
    await t.type('105,-5');
    expect(dims(t).map((d) => (d.kind === 'dimension' ? dimensionText(d) : ''))).toEqual(['100', '50', 'R5']);
    // A straight segment is not a radius.
    await t.type('KOTAPOL');
    await t.pickEntity(r!.id, 50, 0);
    expect(t.messages.at(-1)).toMatch(/nie je oblúk/);
  });

  it('dimensions cannot be trimmed or used as cutting edges', async () => {
    const t = setup();
    await t.type('DLI', '0,0', '100,0', '50,-10');
    await t.type('CIARA', '50,-20', '50,0', '');
    const line = t.entities().find((e) => e.kind === 'line')!;
    await t.type('ORIEZNI');
    await t.pickEntity(line.id, 50, -15);
    // The dimension line at y = -10 is not a cutting edge: the line is erased as uncut (quick trim).
    expect(t.entities().find((e) => e.kind === 'line')).toBeUndefined();
    expect(dims(t)).toHaveLength(1);
  });

  it('file commands are instant commands', async () => {
    const t = setup();
    await t.type('ULOZ', 'OTVOR', 'NOVY', 'DXFOUT', 'DXFIN');
    expect(t.instants).toEqual(['save', 'open', 'newDrawing', 'dxfExport', 'dxfImport']);
  });
});

