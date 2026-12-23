import { describe, expect, it } from 'vitest';
import { sk } from '../i18n/sk';
import { EMPTY_CAM } from '../model/cam';
import { lookupCommand } from '../tools/registry';
import { tabOfItem } from '../tools/ribbon';
import { setup } from './testutil';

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
  ])('%s: Slovak and English alias, tab CNC', (id, names) => {
    for (const n of names) {
      const r = lookupCommand(n);
      expect(r?.kind === 'tool' ? r.tool.id : r?.command, n).toBe(id);
    }
    expect(tabOfItem(id)).toBe('cnc');
  });
});
