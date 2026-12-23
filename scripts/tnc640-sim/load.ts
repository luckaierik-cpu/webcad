/** Runs the unmodified simulator (cycles.js + engine.js) for tests; see README.md. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

type P3 = readonly [number, number, number];
export interface Move {
  /** r = rapid, f = feed, c = cycle cutting, cr = cycle rapid. */
  readonly k: 'r' | 'f' | 'c' | 'cr';
  readonly pts: readonly P3[];
  readonly F: number;
  readonly tool: string;
}
export interface SimTool {
  /** Tool number, radius and length as text, as in TOOL.T. */
  readonly t: string;
  readonly r: string;
  readonly l: string;
}
interface Simulator {
  importText(text: string): unknown[];
  simulate(blocks: unknown[], tools: readonly SimTool[], opt: object): { moves: Move[]; msgs: { l: 'e' | 'w'; m: string }[] };
}

const DIR = join(process.cwd(), 'scripts/tnc640-sim');

function load(): Simulator {
  const code = ['cycles.js', 'engine.js'].map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n');
  const ctx = { module: { exports: {} as unknown }, console };
  vm.runInNewContext(code, ctx, { filename: 'tnc640-sim' });
  return ctx.module.exports as Simulator;
}
let sim: Simulator | null = null;

/** Parses and runs a program. Messages are prefixed "e: " (error) or "w: " (warning). */
export function runProgram(text: string, tools: readonly SimTool[]): { moves: readonly Move[]; msgs: readonly string[] } {
  sim ??= load();
  const { moves, msgs } = sim.simulate(sim.importText(text), tools, {});
  return { moves, msgs: msgs.map((m) => `${m.l}: ${m.m}`) };
}

/** Cutting strokes of drilling cycles: position, start and end height, tool. */
export const cuts = (moves: readonly Move[]) =>
  moves
    .filter((m) => m.k === 'c')
    .map((m) => ({ x: m.pts[0]![0], y: m.pts[0]![1], from: m.pts[0]![2], to: m.pts[m.pts.length - 1]![2], tool: m.tool }));
