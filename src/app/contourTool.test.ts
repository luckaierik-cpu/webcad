import { describe, expect, it } from 'vitest';
import { sk } from '../i18n/sk';
import { AddEntities, ReplaceEntities } from '../commands/entityCommands';
import { AddLayer } from '../commands/layerCommands';
import { sampleEntities, setup, tick } from './testutil';

type T = ReturnType<typeof setup>;
/** Square 0,0–10,10 of four lines (e.g. from ROZLOZ), then whatever the test adds. */
const square = (t: T) => t.type('CIARA', '0,0', '10,0', '10,10', '0,10', 'Z');
const pick = (t: T, i: number, x: number, y: number) => t.pickEntity(t.entities()[i]!.id, x, y);

describe('KONTURA / CONTOUR (scripted)', () => {
  it('a tap on one edge selects the whole loop; the selection goes to the next command', async () => {
    for (const name of ['KONTURA', 'contour']) {
      const t = setup();
      await square(t);
      await t.type('CIARA', '50,0', '60,0', '', name);
      expect(t.runner.promptText).toBe('Ťuknite na hranu kontúry (Enter = koniec) alebo [Tolerancia]:');
      await pick(t, 2, 5, 10);
      expect(t.highlighted()).toHaveLength(4);
      expect(t.messages.at(-1)).toBe('Kontúra: obrys, plocha 100 mm², objekty: 4.');
      const undo = t.undoStack.canUndo;
      await t.type('');
      expect(t.messages.at(-1)).toBe(sk.messages.contoursSelected(1, 4));
      expect(t.undoStack.canUndo).toBe(undo);
      expect([...t.selection.pre].sort()).toEqual(t.entities().slice(0, 4).map((e) => e.id).sort());
      await t.type('ZMAZAT');
      expect(t.entities()).toHaveLength(1);
    }
  });

  it('several loops, a circle, a closed polyline with its direction; picking a loop again changes nothing', async () => {
    const t = setup();
    await t.type('OBDLZNIK', '-5,-5', '20,20', 'KRUZNICA', '5,5', '1');
    await square(t);
    await t.type('KONTURA');
    await pick(t, 0, -5, 0);
    expect(t.messages.at(-1)).toBe('Kontúra: obrys, plocha 625 mm², objekty: 1, smer: proti smeru hodín.');
    await pick(t, 1, 6, 5);
    expect(t.messages.at(-1)).toBe('Kontúra: ostrov, plocha 3.14 mm², objekty: 1.');
    await pick(t, 2, 5, 0);
    expect(t.messages.at(-1)).toContain('kapsa');
    await pick(t, 3, 10, 5);
    await t.type('');
    expect(t.messages.at(-1)).toBe(sk.messages.contoursSelected(3, 6));
    expect(t.selection.pre).toHaveLength(6);
  });

  it('asks at a branch: the picked edge decides; the place is marked meanwhile', async () => {
    const t = setup();
    await square(t);
    await t.type('CIARA', '10,0', '20,0', '20,10', '10,10', '', 'KONTURA');
    const ids = t.entities().map((e) => e.id);
    await pick(t, 0, 5, 0);
    expect(t.runner.promptText).toBe(sk.prompts.contourBranch(2));
    expect(t.marks()).toEqual([{ kind: 'branch', point: { x: 10, y: 0 } }]);
    expect(t.highlighted()).toEqual([ids[0]]);
    // Only the edges that continue can be picked.
    expect(t.entities().filter((e) => t.runner.entityFilter!(e)).map((e) => e.id)).toEqual([ids[1], ids[4]]);
    await pick(t, 4, 15, 0);
    await pick(t, 2, 5, 10); // second branch, at 10,10
    expect(t.marks()).toEqual([]);
    expect(t.messages.at(-1)).toContain('plocha 200 mm², objekty: 6');
    // Enter at a branch leaves the loop out, the ones found before stay.
    await pick(t, 1, 10, 5);
    await t.type('');
    expect(t.messages.at(-1)).toBe(sk.messages.contourSkipped);
    await t.type('');
    expect(t.selection.pre).toHaveLength(6);
  });

  it('Esc at a branch: no mark, no selection', async () => {
    const t = setup();
    await square(t);
    await t.type('CIARA', '10,0', '20,0', '', 'KONTURA');
    await pick(t, 0, 5, 0);
    expect(t.marks()).toHaveLength(1);
    t.runner.cancel();
    await tick();
    expect([t.marks(), t.selection.pre, t.highlighted()]).toEqual([[], [], []]);
  });

  it('gap 0.005 mm is bridged, 0.5 mm is reported and marked; Tolerancia', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '10,0.5', '10,10', '0,0', '', 'KONTURA');
    await pick(t, 0, 5, 0);
    expect(t.messages.at(-1)).toBe('Kontúra nie je uzavretá: v bode 10, 0 nič nenadväzuje (najbližší koniec je 0.5 mm ďaleko). Miesto je vyznačené.');
    expect(t.marks()).toEqual([{ kind: 'end', point: { x: 10, y: 0 } }]);
    await t.type('T', '-1', '0.5');
    expect(t.vars.contourTol).toBe(0.5);
    await pick(t, 0, 5, 0);
    expect(t.marks()).toEqual([]);
    expect(t.messages.at(-1)).toContain('objekty: 3');
    const u = setup();
    await u.type('CIARA', '0,0', '10,0', '', 'CIARA', '10,0.005', '10,10', '0,0', '', 'KONTURA');
    await pick(u, 0, 5, 0);
    await u.type('');
    expect(u.selection.pre).toHaveLength(3);
  });

  it('the mark of an open contour stays after the command and goes with the next one, but not with ZOOM', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'KONTURA');
    await pick(t, 0, 5, 0);
    await t.type('');
    expect(t.selection.pre).toEqual([]);
    expect(t.marks()).toHaveLength(1);
    await t.type('ZOOM', 'R');
    expect(t.marks()).toHaveLength(1);
    await t.type('CIARA');
    expect(t.marks()).toEqual([]);
  });

  it('texts, dimensions and locked layers are not part of a contour', async () => {
    const t = setup();
    await square(t);
    await t.type('DT', '10,0', '', '', 'A', 'KOTALIN', '0,0', '10,0', '5,-5', 'KONTURA');
    const [a, , , , text, dim] = t.entities();
    expect([a!, text!, dim!].map((e) => t.runner.entityFilter!(e))).toEqual([true, false, false]);
    await pick(t, 0, 5, 0);
    expect(t.messages.at(-1)).toContain('objekty: 4');
    // One edge on a locked layer: it cannot be selected, so the loop does not close.
    t.undoStack.execute(new AddLayer({ id: 'lock', name: 'Zámok', color: 1, visible: true, locked: true }));
    const edge = t.entities()[1]!;
    t.undoStack.execute(new ReplaceEntities([edge], [{ ...edge, layerId: 'lock' }], 'x'));
    await pick(t, 0, 5, 0);
    expect(t.messages.at(-1)).toContain('Kontúra nie je uzavretá');
  });

  it('the sample part: outline of 8 objects, holes and slot are pockets', async () => {
    const t = setup();
    t.undoStack.execute(new AddEntities([...sampleEntities()], 'x'));
    await t.type('KONTURA');
    const all = t.entities();
    const role = async (i: number) => {
      await pick(t, i, 0, 0);
      return t.messages.at(-1)!;
    };
    const hole = all.findIndex((e) => e.kind === 'circle' && e.r === 20);
    expect(await role(hole)).toBe('Kontúra: kapsa, plocha 1256.64 mm², objekty: 1.');
    const arc = all.findIndex((e) => e.kind === 'arc' && e.r === 5);
    expect(await role(arc)).toContain('Kontúra: kapsa, plocha 678.54 mm², objekty: 4');
    expect(await role(all.findIndex((e) => e.kind === 'polyline'))).toContain('Kontúra: obrys, plocha 19914.16 mm², objekty: 1');
  });
});

describe('DIERY / HOLES (scripted)', () => {
  const sample = () => {
    const t = setup();
    t.undoStack.execute(new AddEntities([...sampleEntities()], 'x'));
    return t;
  };
  const radii = (t: T) => t.selection.pre.map((id) => t.doc.entity(id)).map((e) => (e?.kind === 'circle' ? e.r : null));

  it('sample part: 4× Ø12 and Ø40; the group is chosen by its diameter', async () => {
    for (const name of ['DIERY', 'HOLES']) {
      const t = sample();
      await t.type(name);
      expect(t.messages.at(-1)).toBe('Diery: 5 (4× Ø12, 1× Ø40).');
      expect(t.runner.promptText).toBe('Vyberte priemer (Enter = koniec) alebo [4× Ø12/1× Ø40/Všetky]:');
      await t.type('4'); // a count is not a diameter
      expect(t.messages.at(-1)).toBe(sk.messages.invalidInput);
      await t.type('12');
      expect(t.highlighted()).toHaveLength(4);
      await t.type('');
      expect(radii(t)).toEqual([6, 6, 6, 6]);
      expect(t.undoStack.canRedo).toBe(false);
    }
  });

  it('several groups, all, nothing chosen', async () => {
    const t = sample();
    await t.type('DIERY', '40', '12', '');
    expect(radii(t).sort()).toEqual([20, 6, 6, 6, 6]);
    t.selection.pre = [];
    await t.type('DIERY', 'V', '');
    expect(radii(t)).toHaveLength(5);
    t.selection.pre = [];
    await t.type('DIERY', '');
    expect(t.selection.pre).toEqual([]);
  });

  it('decimal diameters accept a point and a comma; one group has no Všetky; no circles', async () => {
    const t = setup();
    await t.type('KRUZNICA', '0,0', '2.75', 'DIERY');
    expect(t.runner.options.map((o) => o.label)).toEqual(['1× Ø5.5']);
    await t.type('5,5', '');
    expect(radii(t)).toEqual([2.75]);
    const u = setup();
    await u.type('CIARA', '0,0', '5,5', '', 'DIERY');
    expect(u.messages.at(-1)).toBe(sk.messages.noHoles);
    expect(u.runner.activeTool).toBeNull();
  });
});

describe('KONTROLA / CHECK (scripted)', () => {
  it('sample part: 1 outline and 6 pockets, no problems, nothing changed', async () => {
    for (const name of ['KONTROLA', 'CHECK']) {
      const t = setup();
      t.undoStack.execute(new AddEntities([...sampleEntities()], 'x'));
      const before = t.entities();
      await t.type(name);
      expect(t.messages.slice(-2)).toEqual([
        'Uzavreté kontúry: 7 (obrysy: 1, kapsy a diery: 6, ostrovy: 0), neuzavreté: 0.',
        'Bez chýb: žiadne medzery nad 0.01 mm, vetvenia ani pretnutia.',
      ]);
      expect(t.marks()).toEqual([]);
      await t.type('');
      expect(t.runner.activeTool).toBeNull();
      expect(t.entities()).toEqual(before);
    }
  });

  it('0.005 mm passes, 0.5 mm is reported and marked; the tolerance checks again; the marks stay', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '10,0', '', 'CIARA', '10,0.5', '10,10', '0,0.005', '', 'KONTROLA');
    expect(t.messages.slice(-3)).toEqual([
      'Uzavreté kontúry: 0 (obrysy: 0, kapsy a diery: 0, ostrovy: 0), neuzavreté: 1.',
      'Medzera 0.5 mm v bode 10, 0.25',
      sk.messages.checkFound(1),
    ]);
    expect(t.marks()).toMatchObject([{ kind: 'gap', point: { x: 10, y: 0.25 } }]);
    await t.type('T', '0.5');
    expect(t.messages.at(-1)).toBe(sk.messages.checkClean(0.5));
    expect(t.marks()).toEqual([]);
    await t.type('T', '0', '');
    expect(t.marks()).toHaveLength(2);
    expect(t.runner.activeTool).toBeNull();
  });

  it('long lists are shortened; nothing to check', async () => {
    const t = setup();
    for (let i = 0; i < 6; i++) await t.type('CIARA', `0,${i * 5}`, `10,${i * 5}`, '');
    await t.type('KONTROLA');
    expect(t.marks()).toHaveLength(12);
    expect(t.messages.slice(-2)).toEqual([sk.messages.checkMore(2), sk.messages.checkFound(12)]);
    const u = setup();
    await u.type('DT', '0,0', '', '', 'A', 'KONTROLA');
    expect(u.messages.at(-1)).toBe(sk.messages.checkNothing);
    expect(u.runner.activeTool).toBeNull();
  });
});
