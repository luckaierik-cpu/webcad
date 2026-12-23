/**
 * Independent check of the generated programs: the TNC 640 simulator from Programovanie-cnc
 * (unmodified copy in scripts/tnc640-sim) parses the text and runs it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { circleShape } from '../../geometry/shapes';
import { vec, type Vec2 } from '../../geometry/vec';
import { holeRefs } from '../../cam/drill';
import { DRILL_CYCLES, type CamData } from '../../model/cam';
import { TEST_CAM, TEST_Q, testOperation } from './testdata';
import { writeKlartext } from './writer';

type P3 = readonly [number, number, number];
interface Move {
  /** r = rapid, f = feed, c = cycle cutting, cr = cycle rapid. */
  readonly k: 'r' | 'f' | 'c' | 'cr';
  readonly pts: readonly P3[];
  readonly F: number;
  readonly tool: string;
}
interface Simulator {
  importText(text: string): unknown[];
  simulate(blocks: unknown[], tools: unknown[], opt: object): { moves: Move[]; msgs: { l: 'e' | 'w'; m: string }[] };
}

function loadSimulator(): Simulator {
  const dir = join(__dirname, '../../../scripts/tnc640-sim');
  const code = ['cycles.js', 'engine.js'].map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const ctx = { module: { exports: {} as unknown }, console };
  vm.runInNewContext(code, ctx, { filename: 'tnc640-sim' });
  return ctx.module.exports as Simulator;
}
const sim = loadSimulator();

function run(text: string, cam: CamData) {
  const tools = cam.tools.map((t) => ({ t: String(t.number), r: String(t.radius), l: '100' }));
  const { moves, msgs } = sim.simulate(sim.importText(text), tools, {});
  return { moves, msgs: msgs.map((m) => `${m.l}: ${m.m}`) };
}
const simulate = (cam: CamData) => run(writeKlartext('TEST', cam), cam);

/** Cutting strokes: position, start and end height, feed and tool of each. */
const cuts = (moves: readonly Move[]) =>
  moves.filter((m) => m.k === 'c').map((m) => ({ x: m.pts[0]![0], y: m.pts[0]![1], from: m.pts[0]![2], to: m.pts[m.pts.length - 1]![2], tool: m.tool }));

/** Rapid moves in the plane must stay above the stock; down moves at rapid must stop above the surface. */
function expectSafeRapids(moves: readonly Move[], top: number): void {
  for (const m of moves) {
    if (m.k === 'c') continue;
    for (let i = 1; i < m.pts.length; i++) {
      const [a, b] = [m.pts[i - 1]!, m.pts[i]!];
      const inPlane = Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6;
      const lowest = inPlane ? Math.min(a[2], b[2]) : b[2] < a[2] ? b[2] : Infinity;
      expect(lowest, `rapid ${a.join()} → ${b.join()}`).toBeGreaterThan(top);
    }
  }
}

const HOLES: readonly Vec2[] = [vec(20, 20), vec(180, 20), vec(180, 80), vec(20, 80)];

describe('generated programs in the TNC 640 simulator', () => {
  it('the check itself works: the simulator reports a broken program', () => {
    const text = writeKlartext('TEST', TEST_CAM);
    expect(run(text.replace(/ {4}Q202.*\r\n/, ''), TEST_CAM).msgs.join()).toContain('e:');
    expect(run(text.replace('CALL LBL 1', 'CALL LBL 7'), TEST_CAM).msgs.join()).toContain('e:');
    expect(run(text.replace('Q201=-20', 'Q201=+20'), TEST_CAM).msgs.length).toBeGreaterThan(0);
  });

  it.each(DRILL_CYCLES)('cycle %d: no error or warning, right positions, heights and tool', (cycle) => {
    const cam: CamData = { ...TEST_CAM, operations: [testOperation('o1', cycle, cycle === 207 ? 't4' : 't1')] };
    const { moves, msgs } = simulate(cam);
    expect(msgs).toEqual([]);
    const strokes = cuts(moves);
    expect(strokes).toHaveLength(4);
    strokes.forEach((s, i) => {
      expect(Math.abs(s.x - HOLES[i]!.x)).toBeLessThanOrEqual(0.001);
      expect(Math.abs(s.y - HOLES[i]!.y)).toBeLessThanOrEqual(0.001);
      expect(s.from).toBeCloseTo(TEST_Q[cycle].Q200!, 6);
      expect(s.to).toBeCloseTo(TEST_Q[cycle].Q201!, 6);
      expect(s.tool).toBe(cycle === 207 ? '20' : '5');
    });
    expectSafeRapids(moves, 0);
  });

  it('centering, drilling, reaming and tapping in one program on shared positions, datum in the middle', () => {
    const cam: CamData = {
      ...TEST_CAM,
      datum: vec(100, 50),
      operations: [testOperation('o1', 240, 't2'), testOperation('o2', 200, 't1'), testOperation('o3', 201, 't3'), testOperation('o4', 207, 't4')],
    };
    const { moves, msgs } = simulate(cam);
    expect(msgs).toEqual([]);
    const strokes = cuts(moves);
    expect(strokes.map((s) => s.tool).join()).toBe('3,3,3,3,5,5,5,5,12,12,12,12,20,20,20,20');
    expect(strokes.map((s) => s.to).filter((_, i) => i % 4 === 0)).toEqual([-3, -20, -18.5, -15]);
    strokes.forEach((s, i) => {
      expect(s.x).toBeCloseTo(HOLES[i % 4]!.x - 100, 3);
      expect(s.y).toBeCloseTo(HOLES[i % 4]!.y - 50, 3);
    });
    expectSafeRapids(moves, 0);
  });

  it('part below the program zero, coordinates that are not round', () => {
    const at = vec(33.33333333, 66.66666666);
    const cam: CamData = {
      ...TEST_CAM,
      stock: { min: { x: 0, y: 0, z: -30 }, max: { x: 200, y: 100, z: -10 } },
      operations: [testOperation('o1', 200, 't1', { holes: holeRefs([{ ...circleShape(at, 6), id: 'x' }]), q: { ...TEST_Q[200], Q203: -10, Q201: -9.75 } })],
    };
    const { moves, msgs } = simulate(cam);
    expect(msgs).toEqual([]);
    const [s] = cuts(moves);
    expect(Math.hypot(s!.x - at.x, s!.y - at.y)).toBeLessThanOrEqual(0.001);
    expect([s!.from, s!.to]).toEqual([-8, -19.75]);
    expectSafeRapids(moves, -10);
  });

  it('a surface below the top of solid stock: the simulator warns of rapid traverse into the material', () => {
    const { msgs } = simulate({ ...TEST_CAM, operations: [testOperation('o1', 200, 't1', { q: { ...TEST_Q[200], Q203: -10, Q201: -9.75 } })] });
    expect(msgs.join()).toContain('Rýchloposuv cyklu do materiálu');
  });

  it.each([2, 11, 16, 18])('software version 34059x-%d: accepted without errors', (tncVersion) => {
    const cam: CamData = { ...TEST_CAM, tncVersion, operations: [testOperation('o1', 240, 't2'), testOperation('o2', 200, 't1')] };
    const { msgs } = simulate(cam);
    // The simulator follows version 17 and warns about parameters older versions do not have.
    expect(msgs.filter((m) => m.startsWith('e:'))).toEqual([]);
    if (tncVersion >= 16) expect(msgs).toEqual([]);
  });
});
