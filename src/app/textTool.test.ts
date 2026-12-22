import { describe, expect, it } from 'vitest';
import { chainShapes } from '../geometry/chain';
import { isCurve } from '../geometry/shapes';
import { sk } from '../i18n/sk';
import { setup, tick } from './testutil';

const texts = (t: ReturnType<typeof setup>) => t.entities().filter((e) => e.kind === 'text');

describe('TEXT / DT (scripted)', () => {
  it('insertion point, height, angle, content; one undo step, redo', async () => {
    const t = setup();
    await t.type('TEXT', '10,20', '5', '30');
    expect(t.runner.pendingKind).toBe('text');
    await t.type('Čap Ø12 – ľavý');
    expect(texts(t)).toHaveLength(1);
    const e = t.entities()[0]!;
    expect(e).toMatchObject({ kind: 'text', pos: { x: 10, y: 20 }, height: 5, value: 'Čap Ø12 – ľavý' });
    expect(e.kind === 'text' && e.angle).toBeCloseTo(Math.PI / 6, 12);
    expect(t.runner.activeTool).toBeNull();
    t.undoStack.undo();
    expect(t.entities()).toHaveLength(0);
    t.undoStack.redo();
    expect(t.entities()).toEqual([e]);
  });
  it('aliases DTEXT and DT; Enter takes the defaults 2.5 mm and 0°, then the last values', async () => {
    const t = setup();
    await t.type('dtext', '0,0', '', '', 'A', 'DT', '0,10', '7', '90', 'B', 'DT', '0,20', '', '', 'C');
    expect(texts(t).map((e) => (e.kind === 'text' ? [e.height, Math.round((e.angle * 180) / Math.PI)] : null))).toEqual([
      [2.5, 0],
      [7, 90],
      [7, 90],
    ]);
  });
  it('height 0 or negative is rejected and asked again; a picked point gives the height', async () => {
    const t = setup();
    await t.type('DT', '0,0', '0');
    expect(t.messages.at(-1)).toBe(sk.messages.invalidDistance);
    await t.type('-3', '0,4', '0', 'x');
    expect(texts(t)[0]).toMatchObject({ height: 4 });
  });
  it('the content is taken literally: numbers, coordinates and option letters are text', async () => {
    const t = setup();
    for (const v of ['100', '10,20', 'V', 'Späť', '@5<3']) await t.type('DT', '0,0', '', '', v);
    expect(texts(t).map((e) => (e.kind === 'text' ? e.value : ''))).toEqual(['100', '10,20', 'V', 'Späť', '@5<3']);
  });
  it('%%c, %%d, %%p become Ø, °, ±', async () => {
    const t = setup();
    await t.type('DT', '0,0', '', '', '%%c12 %%p0,1');
    expect(texts(t)[0]).toMatchObject({ value: 'Ø12 ±0,1' });
  });
  it('empty content or Esc adds nothing and makes no undo step', async () => {
    const t = setup();
    await t.type('DT', '0,0', '', '', '   ');
    expect(t.runner.activeTool).toBeNull();
    await t.type('DT', '0,0', '', '');
    t.runner.cancel();
    await tick();
    expect(t.entities()).toHaveLength(0);
    expect(t.undoStack.canUndo).toBe(false);
  });
  it('previews the typed content', async () => {
    const t = setup();
    await t.type('DT', '1,2', '4', '0');
    expect(t.runner.textPreview('Abc')).toMatchObject([{ kind: 'text', value: 'Abc', height: 4 }]);
    expect(t.runner.textPreview('')).toEqual([]);
  });
});

describe('UPRAVTEXT / TEXTEDIT (scripted)', () => {
  const one = async () => {
    const t = setup();
    await t.type('DT', '10,20', '5', '0', 'Diel A');
    return { t, id: t.entities()[0]!.id };
  };
  it('changes the content, keeps id and place; one undo step, redo; repeats until Enter', async () => {
    const { t, id } = await one();
    await t.type('UPRAVTEXT');
    await t.pickEntity(id, 11, 21);
    expect(t.runner.textRequest?.initial).toBe('Diel A');
    await t.type('Žeriav');
    expect(t.entities()[0]).toMatchObject({ id, value: 'Žeriav', height: 5, pos: { x: 10, y: 20 } });
    expect(t.runner.pendingKind).toBe('entity');
    await t.type('');
    expect(t.runner.activeTool).toBeNull();
    t.undoStack.undo();
    expect(t.entities()[0]).toMatchObject({ value: 'Diel A' });
    t.undoStack.redo();
    expect(t.entities()[0]).toMatchObject({ value: 'Žeriav' });
  });
  it('height and angle by options together with the content: one undo step', async () => {
    const { t, id } = await one();
    await t.type('ED');
    await t.pickEntity(id, 11, 21);
    t.runner.submitOption('height', 'Diel B');
    await tick();
    await t.type('0', '8');
    expect(t.runner.textRequest?.initial).toBe('Diel B');
    t.runner.submitOption('angle', 'Diel B');
    await tick();
    await t.type('90', 'Diel B');
    const e = t.entities()[0]!;
    expect(e).toMatchObject({ id, value: 'Diel B', height: 8 });
    expect(e.kind === 'text' && e.angle).toBeCloseTo(Math.PI / 2, 12);
    t.undoStack.undo();
    expect(t.entities()[0]).toMatchObject({ value: 'Diel A', height: 5, angle: 0 });
  });
  it('no change = no undo step; Esc keeps the text; TEXTEDIT and DDEDIT', async () => {
    const { t, id } = await one();
    const rev = t.doc.revision;
    await t.type('TEXTEDIT');
    await t.pickEntity(id, 11, 21);
    await t.type('Diel A');
    await t.pickEntity(id, 11, 21);
    await t.type(''); // empty content keeps the old one
    t.runner.cancel();
    await tick();
    await t.type('DDEDIT');
    await t.pickEntity(id, 11, 21);
    t.runner.submitOption('height', 'X');
    await tick();
    await t.type('9');
    t.runner.cancel();
    await tick();
    expect(t.doc.revision).toBe(rev);
  });
  it('offers only texts', async () => {
    const { t } = await one();
    await t.type('C', '0,0', '5', 'ED');
    const f = t.runner.entityFilter!;
    expect(t.entities().map(f)).toEqual([true, false]);
  });
});

describe('modify commands on texts', () => {
  const withText = async () => {
    const t = setup();
    await t.type('DT', '10,0', '5', '0', 'Diel');
    const id = t.entities()[0]!.id;
    t.selection.pre = [id];
    return { t, id };
  };
  it('POSUN, KOPIA, OTOC, MIERKA, POLE, ZMAZAT', async () => {
    const { t, id } = await withText();
    await t.type('POSUN', '0,0', '5,5');
    expect(t.doc.entity(id)).toMatchObject({ pos: { x: 15, y: 5 } });
    t.selection.pre = [id];
    await t.type('KOPIA', '0,0', '0,20', '');
    expect(texts(t)).toHaveLength(2);
    t.selection.pre = [id];
    await t.type('OTOC', '15,5', '90');
    expect(t.doc.entity(id)).toMatchObject({ angle: Math.PI / 2 });
    t.selection.pre = [id];
    await t.type('MIERKA', '15,5', '2');
    expect(t.doc.entity(id)).toMatchObject({ height: 10 });
    t.selection.pre = [id];
    await t.type('POLE', 'O', '1', '3', '20');
    expect(texts(t)).toHaveLength(4);
    t.selection.pre = [id];
    await t.type('ZMAZAT');
    expect(texts(t)).toHaveLength(3);
    for (let i = 0; i < 6; i++) t.undoStack.undo();
    expect(t.entities()).toEqual([expect.objectContaining({ id, pos: { x: 10, y: 0 }, height: 5, angle: 0 })]);
  });
  it('ZRKADLI keeps the text readable', async () => {
    const { t, id } = await withText();
    await t.type('ZRKADLI', '0,0', '0,10', 'A');
    const e = t.doc.entity(id)!;
    if (e.kind !== 'text') throw new Error('kind');
    expect(Math.cos(e.angle)).toBeCloseTo(1, 12);
    expect(e.value).toBe('Diel');
    expect(e.pos.x).toBeLessThan(-10);
  });
  it('contour commands ignore texts', async () => {
    const { t, id } = await withText();
    await t.type('L', '0,0', '10,0', '10,10', 'Z');
    const all = t.entities();
    const { chains } = chainShapes(all.filter(isCurve));
    expect(chains).toHaveLength(1);
    t.selection.pre = all.map((e) => e.id);
    await t.type('SPOJ');
    expect(t.entities().map((e) => e.kind).sort()).toEqual(['polyline', 'text']);
    expect(t.messages.at(-1)).toMatch(/Preskočené objekty: 1/);
    // Neither a target nor an edge of trim, extend, offset, fillet.
    for (const cmd of ['ORIEZNI', 'PREDLZ', 'ODSAD']) {
      await t.type(cmd, ...(cmd === 'ODSAD' ? ['1'] : []));
      expect(t.runner.entityFilter!(t.doc.entity(id)!)).toBe(false);
      await t.type('');
    }
  });
});
