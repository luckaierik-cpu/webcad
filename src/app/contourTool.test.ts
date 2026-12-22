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
