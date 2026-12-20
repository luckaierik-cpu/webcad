import { describe, expect, it } from 'vitest';
import { arcEndPoint, arcMidPoint, arcStartPoint } from '../geometry/arc';
import { vec } from '../geometry/vec';
import { UndoStack } from '../commands/undoStack';
import { CadDocument } from '../model/document';
import type { Entity } from '../model/entities';
import type { InstantCommand } from '../tools/registry';
import { formatPrompt, matchOption, ToolRunner } from './toolRunner';

const tick = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const doc = new CadDocument();
  const undoStack = new UndoStack(doc);
  const messages: string[] = [];
  const instants: InstantCommand[] = [];
  const zooms: string[] = [];
  const runner = new ToolRunner({
    doc,
    undoStack,
    view: { zoomExtents: () => zooms.push('extents'), zoomWindow: () => zooms.push('window') },
    message: (t) => messages.push(t),
    instant: (c) => instants.push(c),
    changed: () => {},
  });
  /** Submits each input and lets the tool advance. */
  const type = async (...inputs: string[]) => {
    for (const i of inputs) {
      runner.submitText(i);
      await tick();
    }
  };
  const entities = () => [...doc.entities()] as Entity[];
  return { doc, undoStack, runner, messages, instants, zooms, type, entities };
}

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
