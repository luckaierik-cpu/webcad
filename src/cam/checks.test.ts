import { describe, expect, it } from 'vitest';
import { circleShape, lineShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { FOUR_HOLES, TEST_CAM, TEST_Q, testOperation } from '../io/klartext/testdata';
import { EMPTY_CAM, type CamData, type CamTool, type CycleParam, type DrillCycle } from '../model/cam';
import { CadDocument } from '../model/document';
import { makeEntity } from '../model/entities';
import { changedHoles, checkProgram, refreshHoles } from './checks';

/** Drawing with the four holes of the test operation and the given CAM data. */
function docWith(cam: CamData): CadDocument {
  const doc = new CadDocument();
  for (const h of FOUR_HOLES) doc.addEntity(makeEntity(circleShape(h.center, h.r), h.entityId, '0'));
  doc.setCam(cam);
  return doc;
}
const codes = (cam: CamData) => checkProgram(docWith(cam)).errors.map((e) => ('q' in e ? `${e.code} ${e.q}` : e.code));
const withTool = (patch: Partial<CamTool>, cycle: DrillCycle = 200): CamData => ({
  ...TEST_CAM,
  tools: [{ ...TEST_CAM.tools[0]!, ...patch }],
  operations: [testOperation('o1', cycle, 't1')],
});
const withQ = (patch: Partial<Record<CycleParam, number | undefined>>, cycle: DrillCycle = 200): CamData => ({
  ...TEST_CAM,
  operations: [testOperation('o1', cycle, 't1', { q: { ...TEST_Q[cycle], ...patch } })],
});

describe('checkProgram: what blocks the export', () => {
  it('complete data pass for every cycle', () => {
    for (const c of [240, 200, 201, 207] as const) expect(checkProgram(docWith(withQ({}, c))), String(c)).toEqual({ errors: [], warnings: [] });
  });
  it('nothing entered: everything that is missing is listed at once', () => {
    expect(codes(EMPTY_CAM)).toEqual(['noVersion', 'noDatum', 'noStock', 'noSafeZ', 'noOperations']);
  });
  it.each([
    ['software version', { tncVersion: null }, ['noVersion']],
    ['a version whose cycles are not known', { tncVersion: 13 }, ['unknownVersion']],
    ['datum', { datum: null }, ['noDatum']],
    ['stock', { stock: null }, ['noStock']],
    ['clearance height', { safeZ: null }, ['noSafeZ']],
    ['clearance height inside the stock', { safeZ: -5 }, ['safeZLow']],
    ['clearance height on the top of the stock', { safeZ: 0 }, ['safeZLow']],
    ['tool', { operations: [testOperation('o1', 200, 't1', { toolId: null })] }, ['noTool']],
    ['coolant', { operations: [testOperation('o1', 200, 't1', { coolant: null })] }, ['noCoolant']],
    ['holes', { operations: [testOperation('o1', 200, 't1', { holes: [] })] }, ['noHoles']],
  ] as const)('%s', (_name, patch, expected) => {
    expect(codes({ ...TEST_CAM, ...patch })).toEqual(expected);
  });
  it('tool number, speed and feed; zero and negative values from a file count as missing', () => {
    expect(codes(withTool({ number: null, speed: null, feed: null }))).toEqual(['noToolNumber', 'noSpeed', 'noFeed']);
    expect(codes(withTool({ number: 0, speed: 0, feed: -1 }))).toEqual(['noToolNumber', 'noSpeed', 'noFeed']);
    expect(codes(withTool({ number: 5.2 }))).toEqual(['noToolNumber']);
    expect(codes(withTool({ feed: 0.00001 }))).toEqual(['noFeed']); // would be written as F0
    // The radius is not written to the program.
    expect(codes(withTool({ radius: null }))).toEqual([]);
  });
  it('tapping needs the pitch instead of the feed rate', () => {
    expect(codes(withTool({ feed: null }, 207))).toEqual([]);
    expect(codes(withQ({ Q239: undefined }, 207))).toEqual(['missing Q239']);
  });
  it.each(['Q200', 'Q201', 'Q202', 'Q203', 'Q204', 'Q210', 'Q211', 'Q395'] as const)('cycle 200 without %s', (q) => {
    expect(codes(withQ({ [q]: undefined }))).toEqual([`missing ${q}`]);
  });
  it('a depth that is not negative, also one that would be written as 0', () => {
    for (const Q201 of [20, 0, -0.00001]) expect(codes(withQ({ Q201 }))).toEqual(['invalid Q201']);
  });
  it('parameters of a newer software are required only by it', () => {
    const q = { Q342: undefined, Q253: undefined };
    expect(codes({ ...withQ(q, 240), tncVersion: 11 })).toEqual([]);
    expect(codes({ ...withQ(q, 240), tncVersion: 16 })).toEqual(['missing Q342', 'missing Q253']);
    expect(codes({ ...withQ({ Q395: undefined }), tncVersion: 3 })).toEqual([]);
  });
  it('moves between holes below the top of the stock', () => {
    const low = withQ({ Q203: -10, Q200: 2, Q204: 5 });
    expect(codes(low)).toEqual(['travelLow']);
    expect(codes(withQ({ Q203: -10, Q200: 2, Q204: 11 }))).toEqual([]);
    // Q204 has no effect when it is smaller than Q200.
    expect(codes(withQ({ Q203: -10, Q200: 12, Q204: 0 }))).toEqual([]);
    const one = { ...low, operations: low.operations.map((o) => ({ ...o, holes: o.holes.slice(0, 1) })) };
    expect(codes(one)).toEqual([]); // no move in the plane
  });
  it('a surface below the top of the stock is only a warning: a pocket may be there already', () => {
    const r = checkProgram(docWith(withQ({ Q203: -10 })));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([{ code: 'surfaceLow', index: 1, cycle: 200 }]);
  });
  it('coordinates outside the range of the control', () => {
    expect(codes({ ...TEST_CAM, datum: vec(-1e6, 0) })).toEqual(['range', 'range']);
  });
  it('says which operation is meant', () => {
    const cam = { ...TEST_CAM, operations: [testOperation('o7', 240, 't2'), testOperation('o3', 200, 't1', { toolId: null })] };
    expect(checkProgram(docWith(cam)).errors).toEqual([{ code: 'noTool', index: 2, cycle: 200 }]);
  });
});

describe('a change of the drawing invalidates the operation', () => {
  const op = TEST_CAM.operations[0]!;
  const move = (doc: CadDocument, id: string, x: number, y: number, r: number) => {
    doc.removeEntity(id);
    doc.addEntity(makeEntity(circleShape(vec(x, y), r), id, '0'));
  };
  it('unchanged drawing: valid, also after an unrelated change', () => {
    const doc = docWith(TEST_CAM);
    doc.addEntity(makeEntity(lineShape(vec(0, 0), vec(9, 9)), 'new', '0'));
    expect(changedHoles(doc, op)).toBe(0);
  });
  it.each([
    ['moved', (d: CadDocument) => move(d, 'e6', 21, 20, 6)],
    ['resized', (d: CadDocument) => move(d, 'e6', 20, 20, 6.5)],
    ['deleted', (d: CadDocument) => void d.removeEntity('e6')],
    ['replaced by another object', (d: CadDocument) => {
      d.removeEntity('e6');
      d.addEntity(makeEntity(lineShape(vec(0, 0), vec(1, 1)), 'e6', '0'));
    }],
  ])('hole %s', (_name, change) => {
    const doc = docWith(TEST_CAM);
    change(doc);
    expect(changedHoles(doc, op)).toBe(1);
    expect(checkProgram(doc).errors).toEqual([{ code: 'changed', index: 1, cycle: 200, count: 1 }]);
  });
  it('refreshing takes the holes as they are now and drops the deleted ones', () => {
    const doc = docWith(TEST_CAM);
    move(doc, 'e6', 25, 25, 6);
    doc.removeEntity('e7');
    const fresh = refreshHoles(doc, op);
    expect(fresh.holes.map((h) => [h.entityId, h.center.x])).toEqual([['e6', 25], ['e8', 180], ['e9', 20]]);
    expect(changedHoles(doc, fresh)).toBe(0);
    expect(fresh.q).toBe(op.q);
  });
});
