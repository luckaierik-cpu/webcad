/**
 * "Ukážkový dielec": the whole app exercised the way it is used on the phone (412 × 915, pen for
 * points, fingers for zoom/pan, on-screen keypad for coordinates, osnap by pen tap). Nothing is
 * written into the model directly; the model is only read back through the debug hook.
 *
 * Part (mm, origin at the bottom-left corner): plate 200 × 100 with R10 corners, holes Ø12 at
 * 20 mm from both edges, center hole Ø40, slot 60 × 10 with semicircular ends 15 mm below the top
 * edge, six dimensions. Layers OBRYS (outline + slot), OTVORY (holes), KOTY (dimensions).
 *
 * UPDATE_SAMPLE=1 additionally writes the saved project to src/app/samples/ (the "Otvoriť ukážku"
 * drawing) and the screenshots to docs/test-screens/.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dimensionGeometry, dimensionValue } from '../src/geometry/dimension';
import type { AnyShape, DimensionShape } from '../src/geometry/shapes';
import { open, pen, state, toPage, touchSession, withoutSavePicker, history, keypad, tapTool, type DebugState, type Vec } from './helpers';

const TOL = 1e-3;
const UPDATE = process.env.UPDATE_SAMPLE === '1';
const SAMPLE_FILE = 'src/app/samples/ukazkovy-dielec.webcad.json';
const SCREENS_DIR = 'docs/test-screens';

type Ent = DebugState['entities'][number] & { layerId: string };
type P = { x: number; y: number };

// ---------------------------------------------------------------- UI helpers (user actions only)

const tool = (page: Page, id: string) => tapTool(page, id);
const option = (page: Page, id: string) => page.locator(`[data-option="${id}"]`).tap();

/** Closes the "ready for offline use" banner the first visit shows (as the user would). */
async function closeOfflineBanner(page: Page): Promise<void> {
  const banner = page.locator('.banner[role="status"]');
  try {
    await banner.waitFor({ state: 'visible', timeout: 15_000 });
  } catch {
    return; // service worker already active: no banner
  }
  await banner.getByRole('button', { name: 'Zavrieť' }).tap();
  await expect(banner).toHaveCount(0);
}

async function layers(page: Page, fn: () => Promise<void>): Promise<void> {
  await tool(page, 'layers');
  await expect(page.getByTestId('layers-panel')).toBeVisible();
  await fn();
  await page.locator('[data-action="close-layers"]').tap();
  await expect(page.getByTestId('layers-panel')).toHaveCount(0);
}

const layerRow = (page: Page, name: string) => page.locator(`.layer-row[data-layer="${name}"]`);

async function setCurrentLayer(page: Page, name: string): Promise<void> {
  await layers(page, () => layerRow(page, name).locator('[data-action="current"]').tap());
  const s = await state(page);
  expect(s.layers.find((l) => l.id === s.currentLayerId)?.name).toBe(name);
}

/** Two-finger pinch centered on a world point (the point stays under the fingers). */
async function pinch(page: Page, at: Vec, factor: number): Promise<void> {
  const c = await toPage(page, at);
  const d0 = 40;
  const t = await touchSession(page);
  await t.send('touchStart', [
    { x: c.x - d0, y: c.y, id: 1 },
    { x: c.x + d0, y: c.y, id: 2 },
  ]);
  const steps = 8;
  const at2 = (d: number) => [
    { x: c.x - d, y: c.y, id: 1 },
    { x: c.x + d, y: c.y, id: 2 },
  ];
  for (let i = 1; i <= steps; i++) await t.send('touchMove', at2(d0 * (1 + ((factor - 1) * i) / steps)));
  await t.send('touchEnd', []);
  await t.close();
}

/** One-finger pan that brings a world point to the canvas center. */
async function panToCenter(page: Page, w: Vec): Promise<void> {
  const from = await toPage(page, w);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const t = await touchSession(page);
  await t.send('touchStart', [{ ...from, id: 1 }]);
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await t.send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, id: 1 }]);
  }
  await t.send('touchEnd', []);
  await t.close();
}

type Pen = Awaited<ReturnType<typeof pen>>;

/** Pen tap a few pixels off a world point: the exact point must come from osnap, not from the tap. */
async function penTap(page: Page, p: Pen, w: Vec, off: Vec = { x: 3, y: -2 }): Promise<void> {
  const s = await toPage(page, w);
  await p.tap(s.x + off.x, s.y + off.y);
}

/** Moves the pen off the canvas so no crosshair is drawn in screenshots. */
async function penAway(page: Page, p: Pen): Promise<void> {
  const box = (await page.locator('.history').boundingBox())!;
  await p.hover(box.x + box.width / 2, box.y + box.height / 2);
}

async function screenshot(page: Page, name: string): Promise<void> {
  const out = test.info().outputPath(name);
  await page.screenshot({ path: out });
  await test.info().attach(name, { path: out, contentType: 'image/png' });
  if (UPDATE) {
    mkdirSync(SCREENS_DIR, { recursive: true });
    copyFileSync(out, `${SCREENS_DIR}/${name}`);
  }
}

/** Dimension texts of the part, in the order of the dimensions drawn. Decimal comma would apply to non-integers. */
const DIM_TEXTS = ['200', '100', '160', '60', 'Ø40', 'R10'];

/**
 * Every dimension is visible on the phone: its text has the right value, is readable (≥ 11 px), lies
 * inside the canvas, and the canvas really has dimension-colored pixels at the text and at the arrows.
 */
async function expectDimensionsVisible(page: Page, where: string): Promise<void> {
  const s = await state(page);
  const dims = s.dimensions.filter((d) => DIM_TEXTS.includes(d.value));
  const inView = dims.filter((d) => d.text.x > 0 && d.text.x < s.viewport.width && d.text.y > 0 && d.text.y < s.viewport.height);
  // At a zoomed-in detail not every dimension is on the screen; at extents all six are.
  if (where.includes('celok') || where.includes('ukážka')) expect(inView.map((d) => d.value).sort(), where).toEqual([...DIM_TEXTS].sort());
  expect(inView.length, `${where}: no dimension in view`).toBeGreaterThan(0);
  for (const d of inView) {
    expect(d.text.px, `${where}: text ${d.value} height px`).toBeGreaterThanOrEqual(11);
    expect(d.arrows.length, `${where}: ${d.value} arrows`).toBeGreaterThanOrEqual(1);
  }
  const lit = await page.evaluate(
    ({ items }) => {
      const canvas = document.querySelector('canvas[data-testid="canvas"]') as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      const k = canvas.width / canvas.clientWidth;
      // ACI 3 (green) is the KOTY layer color; count strongly green pixels in a box.
      const count = (cx: number, cy: number, hw: number, hh: number) => {
        const x0 = Math.max(0, Math.round((cx - hw) * k));
        const y0 = Math.max(0, Math.round((cy - hh) * k));
        const w = Math.max(1, Math.min(canvas.width - x0, Math.round(2 * hw * k)));
        const h = Math.max(1, Math.min(canvas.height - y0, Math.round(2 * hh * k)));
        const data = ctx.getImageData(x0, y0, w, h).data;
        let n = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i + 1]! > 150 && data[i]! < 110 && data[i + 2]! < 110) n++;
        return n;
      };
      return items.map((d) => ({
        value: d.value,
        text: count(d.text.x, d.text.y, d.text.width / 2 + 2, d.text.px / 2 + 2),
        arrows: d.arrows.map((a) => count(a.x, a.y, 1.5, 1.5)),
      }));
    },
    { items: inView },
  );
  for (const l of lit) {
    expect(l.text, `${where}: pixels of text ${l.value}`).toBeGreaterThanOrEqual(15);
    for (const a of l.arrows) expect(a, `${where}: arrow pixels of ${l.value}`).toBeGreaterThanOrEqual(4);
  }
}

// ---------------------------------------------------------------- model comparison

const near = (a: number, b: number) => Math.abs(a - b) <= TOL;
const nearPt = (a: P, b: P) => near(a.x, b.x) && near(a.y, b.y);
const TAU = 2 * Math.PI;
const normAngle = (a: number) => ((a % TAU) + TAU) % TAU;
const nearAngle = (a: number, b: number) => {
  const d = Math.abs(normAngle(a) - normAngle(b));
  return Math.min(d, TAU - d) <= 1e-6;
};
const fmt = (p: P) => `(${p.x.toFixed(4)}, ${p.y.toFixed(4)})`;

/** Order-free matching: every expected item pairs with a distinct actual item within tolerance. */
function expectMatch<A, E>(what: string, actual: readonly A[], expected: readonly E[], same: (a: A, e: E) => boolean): void {
  const free = [...actual];
  const missing = expected.filter((e) => {
    const i = free.findIndex((a) => same(a, e));
    if (i >= 0) free.splice(i, 1);
    return i < 0;
  });
  expect({ missing, unexpected: free }, `${what}: ${JSON.stringify(actual)}`).toEqual({ missing: [], unexpected: [] });
}

function layerName(s: { layers: DebugState['layers'] }, e: Ent): string {
  return s.layers.find((l) => l.id === e.layerId)?.name ?? `?${e.layerId}`;
}

/** Order- and id-independent description of a drawing; every number rounded to the tolerance. */
function canonical(s: { layers: DebugState['layers']; entities: DebugState['entities'] }): string[] {
  const r = (n: number) => (Math.round(n / TOL) * TOL).toFixed(3).replace(/^-0\.000$/, '0.000');
  const pt = (p: P) => `${r(p.x)},${r(p.y)}`;
  const out = s.layers.map((l) => `layer ${l.name} color=${l.color} visible=${l.visible} locked=${l.locked}`);
  for (const raw of s.entities) {
    const e = raw as unknown as Ent;
    const shape = e as unknown as AnyShape;
    const layer = layerName(s, e);
    switch (shape.kind) {
      case 'line':
        out.push(`${layer} line ${[pt(shape.p1), pt(shape.p2)].sort().join(' ')}`);
        break;
      case 'circle':
        out.push(`${layer} circle ${pt(shape.center)} r=${r(shape.r)}`);
        break;
      case 'arc':
        out.push(`${layer} arc ${pt(shape.center)} r=${r(shape.r)} ${r(normAngle(shape.start))}..${r(normAngle(shape.end))}`);
        break;
      case 'polyline': {
        const v = shape.vertices.map((q) => `${pt(q)}:${r(q.bulge)}`);
        // Rotate so the smallest vertex comes first (the start vertex is not significant when closed).
        const k = shape.closed ? v.indexOf([...v].sort()[0]!) : 0;
        out.push(`${layer} polyline closed=${shape.closed} ${[...v.slice(k), ...v.slice(0, k)].join(' ')}`);
        break;
      }
      case 'dimension': {
        // Compared by what is drawn: DXF stores the dimension-line point, not the picked location.
        const g = dimensionGeometry(shape);
        const lines = g.lines.map((l) => [pt(l.p1), pt(l.p2)].sort().join('-')).sort();
        out.push(
          `${layer} dimension ${shape.dimType} ${g.text.value} text@${pt(g.text.pos)} ang=${r(normAngle(g.text.angle))} ` +
            `arrows=${g.arrows.length} lines=${lines.join(' ')}`,
        );
        break;
      }
    }
  }
  return out.sort();
}

/** Rule 2: count and type of objects, sizes and positions (±0.001 mm), layer assignment. */
function verifyPart(s: DebugState): void {
  const ents = s.entities as unknown as Ent[];
  const byLayer = (name: string) => ents.filter((e) => layerName(s, e) === name);
  expect(s.layers.map((l) => l.name)).toEqual(['0', 'OBRYS', 'OTVORY', 'KOTY']);
  expect(ents).toHaveLength(16);
  const kinds = (name: string) => byLayer(name).map((e) => e.kind).sort();
  expect(kinds('OBRYS')).toEqual(['arc', 'arc', 'line', 'line', 'polyline']);
  expect(kinds('OTVORY')).toEqual(['circle', 'circle', 'circle', 'circle', 'circle']);
  expect(kinds('KOTY')).toEqual(Array(6).fill('dimension'));
  expect(byLayer('0')).toHaveLength(0);

  // Outline: closed polyline 200 × 100 with four CCW 90° arcs R10 (bulge tan 22.5°).
  const b = Math.tan(Math.PI / 8);
  const expectedOutline = [
    { x: 10, y: 0, bulge: 0 },
    { x: 190, y: 0, bulge: b },
    { x: 200, y: 10, bulge: 0 },
    { x: 200, y: 90, bulge: b },
    { x: 190, y: 100, bulge: 0 },
    { x: 10, y: 100, bulge: b },
    { x: 0, y: 90, bulge: 0 },
    { x: 0, y: 10, bulge: b },
  ];
  const pl = byLayer('OBRYS').find((e) => e.kind === 'polyline') as unknown as Extract<AnyShape, { kind: 'polyline' }>;
  expect(pl.closed).toBe(true);
  expect(pl.vertices).toHaveLength(8);
  const shift = pl.vertices.findIndex((v) => nearPt(v, expectedOutline[0]!));
  expect(shift, `outline start vertex in ${JSON.stringify(pl.vertices)}`).toBeGreaterThanOrEqual(0);
  expectedOutline.forEach((exp, i) => {
    const v = pl.vertices[(shift + i) % 8]!;
    expect(nearPt(v, exp) && near(v.bulge, exp.bulge), `outline vertex ${i}: ${fmt(v)} b=${v.bulge}, expected ${fmt(exp)} b=${exp.bulge}`).toBe(true);
  });

  // Slot: lines 60 long, 10 apart, semicircles R5; axis 15 mm below the top edge, 10 mm clear of Ø40.
  const lines = byLayer('OBRYS')
    .filter((e) => e.kind === 'line')
    .map((e) => e as unknown as Extract<AnyShape, { kind: 'line' }>);
  const expLines: [P, P][] = [
    [{ x: 70, y: 80 }, { x: 130, y: 80 }],
    [{ x: 70, y: 90 }, { x: 130, y: 90 }],
  ];
  expectMatch('slot lines', lines, expLines, (l, [a, b]) => (nearPt(l.p1, a) && nearPt(l.p2, b)) || (nearPt(l.p1, b) && nearPt(l.p2, a)));
  const arcs = byLayer('OBRYS')
    .filter((e) => e.kind === 'arc')
    .map((e) => e as unknown as Extract<AnyShape, { kind: 'arc' }>);
  const expArcs = [
    { center: { x: 70, y: 85 }, r: 5, start: Math.PI / 2, end: (3 * Math.PI) / 2 },
    { center: { x: 130, y: 85 }, r: 5, start: (3 * Math.PI) / 2, end: Math.PI / 2 },
  ];
  expectMatch('slot arcs', arcs, expArcs, (a, e) => nearPt(a.center, e.center) && near(a.r, e.r) && nearAngle(a.start, e.start) && nearAngle(a.end, e.end));
  // The slot must not touch the center hole Ø40 (top of the hole at y = 70).
  const slotBottom = Math.min(...lines.flatMap((l) => [l.p1.y, l.p2.y]));
  expect(slotBottom - 70, 'clearance between the slot and Ø40').toBeGreaterThan(5);

  // Holes.
  const holes = byLayer('OTVORY').map((e) => e as unknown as Extract<AnyShape, { kind: 'circle' }>);
  const expHoles = [
    { x: 20, y: 20, r: 6 },
    { x: 20, y: 80, r: 6 },
    { x: 100, y: 50, r: 20 },
    { x: 180, y: 20, r: 6 },
    { x: 180, y: 80, r: 6 },
  ];
  expectMatch('holes', holes, expHoles, (c, e) => nearPt(c.center, e) && near(c.r, e.r));

  // Dimensions: type, value and defining points.
  const dims = byLayer('KOTY').map((e) => e as unknown as DimensionShape);
  const q = Math.SQRT1_2 * 10;
  const toLoc = { x: 28, y: -22 };
  const u = Math.hypot(toLoc.x, toLoc.y);
  const dP2 = { x: 100 + (20 * toLoc.x) / u, y: 50 + (20 * toLoc.y) / u };
  const expDims: { type: DimensionShape['dimType']; value: number; p1: P; p2: P; loc: P; rotation?: number }[] = [
    { type: 'linear', value: 200, p1: { x: 0, y: 10 }, p2: { x: 200, y: 10 }, loc: { x: 100, y: -30 }, rotation: 0 },
    { type: 'linear', value: 100, p1: { x: 10, y: 0 }, p2: { x: 10, y: 100 }, loc: { x: -30, y: 50 }, rotation: Math.PI / 2 },
    { type: 'linear', value: 160, p1: { x: 20, y: 20 }, p2: { x: 180, y: 20 }, loc: { x: 100, y: -14 }, rotation: 0 },
    { type: 'linear', value: 60, p1: { x: 20, y: 20 }, p2: { x: 20, y: 80 }, loc: { x: -14, y: 50 }, rotation: Math.PI / 2 },
    { type: 'diameter', value: 40, p1: { x: 200 - dP2.x, y: 100 - dP2.y }, p2: dP2, loc: { x: 128, y: 28 } },
    { type: 'radius', value: 10, p1: { x: 190, y: 90 }, p2: { x: 190 + q, y: 90 + q }, loc: { x: 215, y: 115 } },
  ];
  expect(dims).toHaveLength(expDims.length);
  expDims.forEach((e, i) => {
    const d = dims[i]!;
    const what = `dimension ${i} (${e.type} ${e.value}): p1 ${fmt(d.p1)} p2 ${fmt(d.p2)} loc ${fmt(d.loc)} rot ${d.rotation}`;
    expect(d.dimType, what).toBe(e.type);
    expect(near(dimensionValue(d), e.value), what).toBe(true);
    expect(nearPt(d.p1, e.p1) && nearPt(d.p2, e.p2) && nearPt(d.loc, e.loc), what).toBe(true);
    if (e.rotation !== undefined) expect(nearAngle(d.rotation, e.rotation), what).toBe(true);
  });
}

// ---------------------------------------------------------------- the test

test.beforeEach(async ({ page }) => {
  await withoutSavePicker(page);
  await open(page);
  await closeOfflineBanner(page);
});

test('ukážkový dielec: draw with pen, keypad and touch; verify, save, DXF round trip, ezdxf, sample menu', async ({ page }) => {
  test.setTimeout(240_000);
  expect(page.viewportSize()).toEqual({ width: 412, height: 915 });
  expect((await state(page)).inputMode).toBe('pen');
  const p = await pen(page);

  await test.step('layers OBRYS, OTVORY, KOTY', async () => {
    await layers(page, async () => {
      for (const [name, color] of [
        ['OBRYS', 7],
        ['OTVORY', 4],
        ['KOTY', 3],
      ] as const) {
        await page.locator('[data-action="new-layer"]').tap();
        const input = page.locator('.layer-row').last().locator('[data-action="rename"]');
        await input.fill(name);
        await input.press('Enter');
        await expect(layerRow(page, name)).toHaveCount(1);
        if (color !== 7) {
          await layerRow(page, name).locator('[data-action="color"]').tap();
          await page.locator(`[data-aci="${color}"]`).tap();
        }
      }
    });
    expect((await state(page)).layers.map((l) => [l.name, l.color])).toEqual([
      ['0', 7],
      ['OBRYS', 7],
      ['OTVORY', 4],
      ['KOTY', 3],
    ]);
  });

  await test.step('outline: rectangle 200 × 100, ZAOBLI R10 on the whole polyline', async () => {
    await setCurrentLayer(page, 'OBRYS');
    await tool(page, 'rect');
    await keypad(page, '0,0');
    await keypad(page, '@200,100');
    await tool(page, 'zoom-extents');
    await tool(page, 'fillet');
    await option(page, 'radius');
    await keypad(page, '10');
    await option(page, 'polyline');
    await penTap(page, p, { x: 100, y: 0 }, { x: 0, y: -2 });
    await expect.poll(async () => ((await state(page)).entities[0] as unknown as { vertices: unknown[] }).vertices.length).toBe(8);
  });

  await test.step('slot: two lines (absolute and polar input), ZAOBLI joins the ends', async () => {
    await tool(page, 'line');
    await keypad(page, '70,80');
    await keypad(page, '@60<0');
    await keypad(page, ''); // Enter ends CIARA
    await keypad(page, ''); // Enter at "Príkaz:" repeats CIARA
    expect((await state(page)).activeTool).toBe('line');
    await keypad(page, '70,90');
    await keypad(page, '130,90');
    await keypad(page, '');
    expect((await state(page)).entities).toHaveLength(3);

    // Zoom into the slot with two fingers, center it with one finger.
    const before = (await state(page)).camera.scale;
    await pinch(page, { x: 100, y: 85 }, 3);
    await panToCenter(page, { x: 100, y: 85 });
    expect((await state(page)).camera.scale).toBeGreaterThan(before * 2.5);

    await tool(page, 'fillet');
    await penTap(page, p, { x: 74, y: 80 }, { x: 0, y: 1 });
    await penTap(page, p, { x: 74, y: 90 }, { x: 0, y: -1 });
    await expect.poll(async () => (await state(page)).entities.length).toBe(4);
    await keypad(page, ''); // repeat ZAOBLI
    expect((await state(page)).activeTool).toBe('fillet');
    await penTap(page, p, { x: 126, y: 80 }, { x: 0, y: 1 });
    await penTap(page, p, { x: 126, y: 90 }, { x: 0, y: -1 });
    await expect.poll(async () => (await state(page)).entities.length).toBe(5);
  });

  await test.step('holes: 4 × Ø12 and Ø40 (radius and Priemer option, Enter repeats KRUH)', async () => {
    await setCurrentLayer(page, 'OTVORY');
    await tool(page, 'zoom-extents');
    await tool(page, 'circle');
    await keypad(page, '20,20');
    await keypad(page, '6');
    await keypad(page, '');
    await keypad(page, '180,20');
    await keypad(page, '6');
    await keypad(page, '');
    await keypad(page, '180,80');
    await option(page, 'diameter');
    await keypad(page, '12');
    await keypad(page, '');
    await keypad(page, '20,80');
    await keypad(page, '6');
    await keypad(page, '');
    await keypad(page, '100,50');
    await option(page, 'diameter');
    await keypad(page, '40');
    expect((await state(page)).entities).toHaveLength(10);
  });

  await test.step('dimensions by pen osnap: 200, 100, 160, 60, Ø40, R10', async () => {
    await setCurrentLayer(page, 'KOTY');
    await tool(page, 'zoom-extents');
    // Overall length: endpoints of the corner arcs, location typed below the part.
    await tool(page, 'dimLinear');
    await penTap(page, p, { x: 0, y: 10 }, { x: -3, y: 2 });
    await penTap(page, p, { x: 200, y: 10 }, { x: 3, y: 2 });
    await keypad(page, '100,-30');
    // Overall width.
    await tool(page, 'dimLinear');
    await penTap(page, p, { x: 10, y: 0 }, { x: 2, y: 3 });
    await penTap(page, p, { x: 10, y: 100 }, { x: 2, y: -3 });
    await keypad(page, '-30,50');
    // Hole spacing, centers picked by osnap (center).
    await tool(page, 'dimLinear');
    await penTap(page, p, { x: 20, y: 20 });
    await penTap(page, p, { x: 180, y: 20 });
    await keypad(page, '100,-14');
    await tool(page, 'dimLinear');
    await penTap(page, p, { x: 20, y: 20 });
    await penTap(page, p, { x: 20, y: 80 });
    await keypad(page, '-14,50');
    // Center hole diameter: the circle picked with the pen.
    await tool(page, 'dimDiameter');
    await penTap(page, p, { x: 100 - 20 * Math.SQRT1_2, y: 50 - 20 * Math.SQRT1_2 }, { x: 0, y: 0 });
    await keypad(page, '128,28');
    // Corner radius: the top-right arc of the outline.
    await tool(page, 'dimRadius');
    await penTap(page, p, { x: 190 + 10 * Math.SQRT1_2, y: 90 + 10 * Math.SQRT1_2 }, { x: 0, y: 0 });
    await keypad(page, '215,115');
    const h = await history(page);
    for (const t of ['Kóta: 200', 'Kóta: 100', 'Kóta: 160', 'Kóta: 60', 'Kóta: Ø40', 'Kóta: R10']) expect(h).toContain(t);
  });

  const drawn = await state(page);
  await test.step('model: objects, sizes, positions (±0.001 mm), layers', async () => {
    verifyPart(drawn);
  });

  await test.step('screenshots: whole part, corner, slot', async () => {
    await tool(page, 'zoom-extents');
    await penAway(page, p);
    await expectDimensionsVisible(page, 'celok');
    await screenshot(page, 'ukazkovy-dielec-celok.png');
    await pinch(page, { x: 190, y: 90 }, 4);
    await panToCenter(page, { x: 190, y: 90 });
    await penAway(page, p);
    await expectDimensionsVisible(page, 'detail rohu');
    await screenshot(page, 'ukazkovy-dielec-roh.png');
    await tool(page, 'zoom-extents');
    // Slot detail a bit below the slot axis so the Ø40 dimension is in the picture too.
    await pinch(page, { x: 100, y: 75 }, 3);
    await panToCenter(page, { x: 100, y: 75 });
    await penAway(page, p);
    await expectDimensionsVisible(page, 'detail drážky');
    await screenshot(page, 'ukazkovy-dielec-drazka.png');
    await tool(page, 'zoom-extents');
  });

  const reference = canonical(drawn);
  let projectText = '';
  await test.step('save project (Uložiť) → JSON matches the drawing', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), tool(page, 'save')]);
    expect(download.suggestedFilename()).toBe('vykres.webcad.json');
    projectText = readFileSync((await download.path())!, 'utf8');
    const project = JSON.parse(projectText) as { layers: DebugState['layers']; entities: DebugState['entities'] };
    expect(canonical(project)).toEqual(reference);
    if (UPDATE) await download.saveAs(SAMPLE_FILE);
  });

  let dxfPath = '';
  await test.step('DXF export → ezdxf (independent Python check)', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), tool(page, 'dxfExport')]);
    expect(download.suggestedFilename()).toBe('vykres.dxf');
    dxfPath = test.info().outputPath('vykres.dxf');
    await download.saveAs(dxfPath);
    let out = '';
    try {
      out = execFileSync('python3', ['scripts/check-sample-part.py', dxfPath], { encoding: 'utf8' });
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string; message: string };
      throw new Error(`ezdxf check failed:\n${err.stdout ?? ''}${err.stderr ?? ''}${err.stdout || err.stderr ? '' : err.message}`);
    }
    expect(out).toContain('OK:');
  });

  await test.step('DXF import of the exported file → same model', async () => {
    await tool(page, 'newDrawing');
    await expect.poll(async () => (await state(page)).entities.length).toBe(0);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tool(page, 'dxfImport')]);
    // Passed as content: Playwright cancels the chooser for a path with diacritics (the output folder).
    await chooser.setFiles({ name: 'vykres.dxf', mimeType: 'application/dxf', buffer: readFileSync(dxfPath) });
    await expect.poll(async () => (await state(page)).entities.length).toBe(16);
    const h = await history(page);
    expect(h).toContain('Importované: vykres.dxf (objekty: 16)');
    expect(h).not.toContain('Preskočené');
    expect(canonical(await state(page))).toEqual(reference);
  });

  await test.step('committed sample = drawing; menu "Otvoriť ukážku" opens it', async () => {
    const committed = JSON.parse(readFileSync(SAMPLE_FILE, 'utf8')) as { layers: DebugState['layers']; entities: DebugState['entities'] };
    expect(canonical(committed), `${SAMPLE_FILE} is outdated: run UPDATE_SAMPLE=1 npm test`).toEqual(reference);
    await tool(page, 'newDrawing');
    await page.locator('[data-action="menu"]').tap();
    await page.locator('[data-menu="open-sample"]').tap();
    // With UPDATE_SAMPLE=1 the running build still bundles the previous sample: only the menu is checked.
    if (!UPDATE) await expect.poll(async () => canonical(await state(page))).toEqual(reference);
    const s = await state(page);
    expect(s.fileName).toBe('ukazkovy-dielec');
    expect(s.dirty).toBe(false);
    expect(await history(page)).toContain('Otvorená ukážka');
    await expect.poll(async () => (await state(page)).dimensions.length).toBe(6);
    await expectDimensionsVisible(page, 'ukážka z menu');
  });
  await p.close();
});
