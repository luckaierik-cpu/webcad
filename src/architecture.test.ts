import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Enforces the layering rules from CLAUDE.md:
 * util → geometry → model → cam/commands → tools/snap/io → render/input/ui/app (cam and commands stay
 * independent of each other; snap does not know cam).
 * A module may import only from its own layer or lower ones; geometry and model must not touch DOM/React.
 */
const SRC = join(__dirname);
const ALLOWED: Record<string, readonly string[]> = {
  util: [],
  geometry: ['util'],
  model: ['util', 'geometry'],
  commands: ['util', 'geometry', 'model'],
  cam: ['util', 'geometry', 'model'],
  i18n: [],
  tools: ['util', 'geometry', 'model', 'cam', 'commands', 'i18n'],
  snap: ['util', 'geometry', 'model'],
  io: ['util', 'geometry', 'model', 'cam'],
  input: ['util', 'geometry'],
  render: ['util', 'geometry', 'model', 'cam', 'snap', 'i18n'],
  app: ['util', 'geometry', 'model', 'cam', 'commands', 'tools', 'snap', 'io', 'input', 'render', 'i18n'],
  ui: ['util', 'geometry', 'model', 'cam', 'commands', 'tools', 'snap', 'io', 'input', 'render', 'i18n', 'app'],
};
/** io is pure too: file formats are strings in / strings out; browser storage is injected by app. */
const PURE_LAYERS = ['util', 'geometry', 'model', 'cam', 'commands', 'tools', 'snap', 'io'];
/** Only src/input may read raw pointer / keyboard / wheel events; everyone else consumes InputActions. */
const RAW_INPUT = [
  /addEventListener\(\s*['"`](pointer|key|wheel|mouse|touch|contextmenu)/,
  /\b(PointerEvent|KeyboardEvent|WheelEvent|TouchEvent|MouseEvent)\b/,
  /\bon(Pointer|Key|Mouse|Touch|Wheel)\w*\s*=/,
];
const FORBIDDEN_IN_PURE = [
  /^react/,
  /^react-dom/,
  /\bdocument\./,
  /\bwindow\./,
  /\blocalStorage\b/,
  /HTMLCanvasElement/,
  /CanvasRenderingContext2D/,
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

const files = walk(SRC).filter((f) => !f.endsWith('.test.ts') && !f.endsWith('testutil.ts'));
const importRe = /^\s*(?:import|export)[^'"]*from\s+['"]([^'"]+)['"]/gm;

describe('architecture', () => {
  for (const file of files) {
    const rel = relative(SRC, file);
    const layer = rel.split(sep)[0]!;
    if (!(layer in ALLOWED)) continue;
    it(`${rel} respects layering`, () => {
      const code = readFileSync(file, 'utf8');
      for (const m of code.matchAll(importRe)) {
        const spec = m[1]!;
        if (spec.startsWith('.')) {
          const target = relative(SRC, join(file, '..', spec)).split(sep)[0]!;
          if (target === layer) continue;
          expect(ALLOWED[layer], `${rel} imports ${spec}`).toContain(target);
        } else if (PURE_LAYERS.includes(layer)) {
          expect(spec, `${rel} imports external ${spec}`).not.toMatch(/^react/);
        }
      }
      if (layer !== 'input') {
        const body = code.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
        for (const re of RAW_INPUT) expect(body, `${rel} reads raw input events (${re}); use src/input actions`).not.toMatch(re);
      }
      if (PURE_LAYERS.includes(layer)) {
        const body = code.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
        for (const re of FORBIDDEN_IN_PURE) expect(body, `${rel} uses ${re}`).not.toMatch(re);
      }
    });
  }
});
