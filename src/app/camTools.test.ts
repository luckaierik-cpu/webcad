import { describe, expect, it } from 'vitest';
import { AddEntities } from '../commands/entityCommands';
import { sk } from '../i18n/sk';
import { EMPTY_CAM } from '../model/cam';
import { lookupCommand } from '../tools/registry';
import { tabOfItem } from '../tools/ribbon';
import { sampleEntities, setup } from './testutil';

describe('POLOTOVAR / STOCK', () => {
  it('takes two corners in any order, the top and the bottom', async () => {
    const t = setup();
    await t.type('POLOTOVAR', '201,-1', '-1,101', '0', '-20');
    expect(t.doc.cam.stock).toEqual({ min: { x: -1, y: -1, z: -20 }, max: { x: 201, y: 101, z: 0 } });
    expect(t.messages).toContain(sk.messages.stockSet('202 × 102 × 20 mm, Z od -20 do 0'));
    expect(t.runner.activeTool).toBeNull();
    t.undoStack.undo();
    expect(t.doc.cam).toBe(EMPTY_CAM);
    t.undoStack.redo();
    expect(t.doc.cam.stock?.min.z).toBe(-20);
  });
  it('refuses a flat rectangle and a bottom that is not below the top, and asks again', async () => {
    const t = setup();
    await t.type('stock', '0,0', '0,50', '10,50', '0', '0', '5');
    expect(t.messages).toContain(sk.messages.zeroSize);
    expect(t.messages.filter((m) => m === sk.messages.stockZOrder)).toHaveLength(2);
    expect(t.doc.cam.stock).toBeNull();
    await t.type('-3.5');
    expect(t.doc.cam.stock).toEqual({ min: { x: 0, y: 0, z: -3.5 }, max: { x: 10, y: 50, z: 0 } });
  });
  it.each([[['0,0', '']], [['0,0', '5,5', '']], [['0,0', '5,5', '0', '']]])('Enter without a value (%j) changes nothing: no height is made up', async (inputs) => {
    const t = setup();
    await t.type('POLOTOVAR', ...inputs);
    expect(t.runner.activeTool).toBeNull();
    expect(t.doc.cam).toBe(EMPTY_CAM);
    expect(t.undoStack.canUndo).toBe(false);
  });
});

describe('NULOVYBOD / DATUM', () => {
  it('sets the program zero and keeps the rest', async () => {
    const t = setup();
    await t.type('POLOTOVAR', '0,0', '10,10', '0', '-5', 'NULOVYBOD', '10,20.5');
    expect(t.doc.cam.datum).toEqual({ x: 10, y: 20.5 });
    expect(t.doc.cam.stock).not.toBeNull();
    await t.type('datum', '');
    expect(t.doc.cam.datum).toEqual({ x: 10, y: 20.5 });
    t.undoStack.undo();
    expect(t.doc.cam.datum).toBeNull();
  });
});

describe('CNC commands', () => {
  it.each([
    ['stock', ['POLOTOVAR', 'STOCK']],
    ['datum', ['NULOVYBOD', 'DATUM']],
    ['camSetup', ['PRIPRAVA', 'príprava', 'SETUP']],
    ['camTools', ['NASTROJE', 'nástroje', 'TOOLS']],
    ['drill', ['VRTANIE', 'vŕtanie', 'DRILL']],
    ['klartextExport', ['EXPORTH', 'NCOUT']],
    ['camOperations', ['OPERACIE', 'operácie', 'OPERATIONS']],
  ])('%s: Slovak and English alias, tab CNC', (id, names) => {
    for (const n of names) {
      const r = lookupCommand(n);
      expect(r?.kind === 'tool' ? r.tool.id : r?.command, n).toBe(id);
    }
    expect(tabOfItem(id)).toBe('cnc');
  });
});

describe('VRTANIE / DRILL', () => {
  const sample = async () => {
    const t = setup();
    t.undoStack.execute(new AddEntities(sampleEntities()));
    return t;
  };
  it('takes the holes selected by DIERY and leaves every value empty', async () => {
    const t = await sample();
    await t.type('DIERY', '12', '', 'VRTANIE', '200');
    const [op] = t.doc.cam.operations;
    expect(op).toMatchObject({ id: 'o1', kind: 'drill', cycle: 200, toolId: null, coolant: null, q: {} });
    expect(op!.holes.map((h) => [h.center.x, h.center.y, h.r])).toEqual([[20, 20, 6], [180, 20, 6], [180, 80, 6], [20, 80, 6]]);
    expect(t.messages).toContain(sk.messages.drillHoles('4× Ø12'));
    // The list of operations opens so that the values can be entered.
    expect(t.zooms).toContain('operations');
    t.undoStack.undo();
    expect(t.doc.cam.operations).toHaveLength(0);
    t.undoStack.redo();
    expect(t.doc.cam.operations).toHaveLength(1);
  });
  it.each([['240', 240], ['201', 201], ['207', 207]])('cycle %s', async (typed, cycle) => {
    const t = await sample();
    await t.type('DIERY', '12', '', 'DRILL', typed);
    expect(t.doc.cam.operations[0]!.cycle).toBe(cycle);
  });
  it('skips objects that are not circles and drills concentric circles once', async () => {
    const t = setup();
    await t.type('KRUZNICA', '0,0', '5', 'KRUZNICA', '0,0', '8', 'CIARA', '0,0', '9,9', '');
    t.selection.pre = t.entities().map((e) => e.id);
    await t.type('VRTANIE', '200');
    expect(t.doc.cam.operations[0]!.holes).toHaveLength(1);
    expect(t.messages).toContain(sk.messages.drillSkipped(1));
    expect(t.messages).toContain(sk.messages.drillSamePlace(1));
  });
  it('without holes or without a cycle nothing is added', async () => {
    const t = setup();
    await t.type('CIARA', '0,0', '9,9', '');
    t.selection.pre = t.entities().map((e) => e.id);
    await t.type('VRTANIE');
    expect(t.messages).toContain(sk.messages.drillNoHoles);
    await t.type('VRTANIE', '');
    expect(t.runner.activeTool).toBeNull();
    await t.type('KRUZNICA', '0,0', '5');
    t.selection.pre = [t.entities()[1]!.id];
    await t.type('VRTANIE', '');
    expect(t.doc.cam).toBe(EMPTY_CAM);
    expect(t.zooms).toEqual([]);
  });
});
