import { describe, expect, it } from 'vitest';
import { arcShape, circleShape, dimensionShape, lineShape, polylineShape, textShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import type { DocumentSnapshot } from '../model/document';
import { makeEntity } from '../model/entities';
import { defaultLayer } from '../model/layer';
import { EMPTY_CAM, type CamData } from '../model/cam';
import { parseProject, PROJECT_VERSION, serializeProject } from './project';
// The sample part exactly as saved by the app of version 1; never regenerate.
import sample from './fixtures/projekt-v1.webcad.json?raw';

const snapshot: DocumentSnapshot = {
  layers: [defaultLayer(), { id: 'l1', name: 'Kóty', color: 3, visible: false, locked: true }],
  currentLayerId: 'l1',
  cam: EMPTY_CAM,
  entities: [
    makeEntity(lineShape(vec(0, 0), vec(10, 0)), 'e1', '0'),
    makeEntity(circleShape(vec(1, 2), 3), 'e2', '0'),
    makeEntity(arcShape(vec(0, 0), 5, 0.5, 2), 'e3', '0'),
    makeEntity(polylineShape([{ x: 0, y: 0, bulge: 0 }, { x: 5, y: 0, bulge: 0.4142 }, { x: 5, y: 5, bulge: 0 }], true), 'e4', '0'),
    makeEntity(dimensionShape('linear', vec(0, 0), vec(10, 0), vec(5, -5), 0), 'e5', 'l1'),
    makeEntity(textShape(vec(1, 2), 3.5, 0.5, 'Čap Ø12 „ľavý“'), 'e6', 'l1'),
  ],
};

const base = () => JSON.parse(serializeProject(snapshot, { cx: 1, cy: 2, scale: 3 })) as Record<string, unknown>;
const parseObj = (o: unknown) => parseProject(JSON.stringify(o));

describe('project JSON', () => {
  it('round-trips the whole drawing and the view', () => {
    const r = parseProject(serializeProject(snapshot, { cx: 1, cy: 2, scale: 3 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.snapshot).toEqual(snapshot);
    expect(r.data.view).toEqual({ cx: 1, cy: 2, scale: 3 });
  });

  it('writes the documented header', () => {
    expect(base()).toMatchObject({ format: 'webcad', version: PROJECT_VERSION, units: 'mm' });
  });

  it('rejects non-JSON, foreign JSON and newer versions', () => {
    expect(parseProject('{nope')).toEqual({ ok: false, error: { code: 'notJson' } });
    expect(parseObj({ hello: 1 })).toEqual({ ok: false, error: { code: 'notProject' } });
    expect(parseObj({ ...base(), version: 99 })).toEqual({ ok: false, error: { code: 'newerVersion', version: 99 } });
    expect(parseObj({ ...base(), version: 0 })).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(parseObj({ ...base(), version: '1' })).toMatchObject({ ok: false, error: { code: 'invalid' } });
  });

  it.each([
    ['units', (o: Record<string, unknown>) => ({ ...o, units: 'inch' }), 'units'],
    ['missing layer 0', (o: Record<string, unknown>) => ({ ...o, layers: [] }), 'layers'],
    ['bad layer color', (o: Record<string, unknown>) => ({ ...o, layers: [{ ...defaultLayer(), color: 300 }] }), 'layers[0].color'],
    ['duplicate layer', (o: Record<string, unknown>) => ({ ...o, layers: [defaultLayer(), defaultLayer()] }), 'layers[1].id'],
    ['unknown kind', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'spline', id: 'x', layerId: '0' }] }), 'entities[0].kind'],
    ['NaN coordinate', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'line', id: 'x', layerId: '0', p1: { x: 'a', y: 0 }, p2: { x: 1, y: 1 } }] }), 'entities[0].p1.x'],
    ['zero radius', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'circle', id: 'x', layerId: '0', center: { x: 0, y: 0 }, r: 0 }] }), 'entities[0].r'],
    ['short polyline', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'polyline', id: 'x', layerId: '0', vertices: [{ x: 0, y: 0, bulge: 0 }], closed: false }] }), 'entities[0].vertices'],
    ['bad dimType', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'dimension', dimType: 'angular', id: 'x', layerId: '0', p1: { x: 0, y: 0 }, p2: { x: 0, y: 0 }, loc: { x: 0, y: 0 }, rotation: 0 }] }), 'entities[0].dimType'],
    ['zero text height', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'text', id: 'x', layerId: '0', pos: { x: 0, y: 0 }, height: 0, angle: 0, value: 'a' }] }), 'entities[0].height'],
    ['empty text', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'text', id: 'x', layerId: '0', pos: { x: 0, y: 0 }, height: 1, angle: 0, value: '' }] }), 'entities[0].value'],
    ['unknown layer', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'circle', id: 'x', layerId: 'zz', center: { x: 0, y: 0 }, r: 1 }] }), 'entities[0].layerId'],
    ['duplicate id', (o: Record<string, unknown>) => ({ ...o, entities: [{ kind: 'circle', id: 'x', layerId: '0', center: { x: 0, y: 0 }, r: 1 }, { kind: 'circle', id: 'x', layerId: '0', center: { x: 0, y: 0 }, r: 1 }] }), 'entities[1].id'],
  ])('rejects %s', (_name, mutate, path) => {
    expect(parseObj(mutate(base()))).toEqual({ ok: false, error: { code: 'invalid', path } });
  });

  it('opens a project saved before texts existed', () => {
    const old = {
      format: 'webcad',
      version: 1,
      units: 'mm',
      currentLayerId: '0',
      layers: [{ id: '0', name: '0', color: 7, visible: true, locked: false }],
      entities: [{ kind: 'line', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 }, id: 'e1', layerId: '0' }],
      view: { cx: 0, cy: 0, scale: 1 },
    };
    const r = parseObj(old);
    expect(r.ok && r.data.snapshot.entities).toEqual(old.entities);
    // Version 1 had no CAM data: the project opens with nothing entered.
    expect(r.ok && r.data.snapshot.cam).toEqual(EMPTY_CAM);
  });

  it('drops unknown fields, normalizes arc angles, falls back on an unknown current layer and a bad view', () => {
    const o = base();
    o.currentLayerId = 'nope';
    o.view = { cx: 1, cy: 2, scale: -1 };
    o.entities = [{ kind: 'arc', id: 'a', layerId: '0', center: { x: 0, y: 0 }, r: 1, start: -Math.PI / 2, end: 7, extra: 1 }];
    const r = parseObj(o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.snapshot.currentLayerId).toBe('0');
    expect(r.data.view).toBeNull();
    const a = r.data.snapshot.entities[0]!;
    expect(a).not.toHaveProperty('extra');
    if (a.kind !== 'arc') throw new Error('kind');
    expect(a.start).toBeCloseTo(1.5 * Math.PI, 12);
    expect(a.end).toBeCloseTo(7 - 2 * Math.PI, 12);
  });
});

const cam: CamData = {
  tncVersion: 17,
  stock: { min: { x: -1, y: -1, z: -20 }, max: { x: 201, y: 101, z: 0 } },
  datum: { x: 0, y: 0 },
  safeZ: 100,
  tools: [
    { id: 't1', number: 5, radius: 6, speed: 800, feed: 120 },
    { id: 't2', number: null, radius: null, speed: null, feed: null },
  ],
  operations: [
    {
      id: 'o1',
      kind: 'drill',
      cycle: 200,
      toolId: 't1',
      coolant: true,
      holes: [{ entityId: 'e2', center: { x: 1, y: 2 }, r: 3 }],
      q: { Q200: 2, Q201: -20 },
    },
    { id: 'o2', kind: 'drill', cycle: 207, toolId: null, coolant: null, holes: [], q: {} },
  ],
};

describe('project JSON: CAM data (version 2)', () => {
  const withCam = (change: (c: Record<string, unknown>) => void) => {
    const o = JSON.parse(serializeProject({ ...snapshot, cam }, null)) as Record<string, unknown>;
    change(o.cam as Record<string, unknown>);
    return parseObj(o);
  };
  /** First operation / tool / … of the CAM data as a mutable object. */
  const first = (c: Record<string, unknown>, key: string) => (c[key] as Record<string, unknown>[])[0]!;

  it('round-trips stock, datum, version, tools and operations including values not entered yet', () => {
    const r = parseProject(serializeProject({ ...snapshot, cam }, null));
    expect(r.ok && r.data.snapshot.cam).toEqual(cam);
  });

  it('opens a real file of version 1 unchanged, without CAM data', () => {
    const raw = JSON.parse(sample) as { version: number; entities: unknown[] };
    expect(raw.version).toBe(1);
    const r = parseProject(sample);
    expect(r.ok && r.data.snapshot.entities).toEqual(raw.entities);
    expect(r.ok && r.data.snapshot.cam).toEqual(EMPTY_CAM);
  });

  it('drops unknown fields', () => {
    const r = withCam((c) => {
      c.extra = 1;
      first(c, 'operations').extra = 1;
      (first(c, 'operations').q as Record<string, unknown>).Q999 = 1;
    });
    expect(r.ok && r.data.snapshot.cam).toEqual(cam);
  });

  it.each([
    ['missing tools', (c: Record<string, unknown>) => delete c.tools, 'cam.tools'],
    ['fractional version', (c: Record<string, unknown>) => (c.tncVersion = 1.5), 'cam.tncVersion'],
    ['text version', (c: Record<string, unknown>) => (c.tncVersion = '17'), 'cam.tncVersion'],
    ['inverted stock', (c: Record<string, unknown>) => ((c.stock as { min: { z: number } }).min.z = 5), 'cam.stock'],
    ['datum without y', (c: Record<string, unknown>) => (c.datum = { x: 1 }), 'cam.datum.y'],
    ['undefined safe height', (c: Record<string, unknown>) => delete c.safeZ, 'cam.safeZ'],
    ['text feed', (c: Record<string, unknown>) => (first(c, 'tools').feed = 'fast'), 'cam.tools[0].feed'],
    ['duplicate tool id', (c: Record<string, unknown>) => (first(c, 'tools').id = 't2'), 'cam.tools[1].id'],
    ['duplicate operation id', (c: Record<string, unknown>) => (first(c, 'operations').id = 'o2'), 'cam.operations[1].id'],
    ['unknown operation', (c: Record<string, unknown>) => (first(c, 'operations').kind = 'mill'), 'cam.operations[0].kind'],
    ['unknown cycle', (c: Record<string, unknown>) => (first(c, 'operations').cycle = 203), 'cam.operations[0].cycle'],
    ['unknown tool', (c: Record<string, unknown>) => (first(c, 'operations').toolId = 't9'), 'cam.operations[0].toolId'],
    ['text depth', (c: Record<string, unknown>) => (first(c, 'operations').q = { Q201: '-20' }), 'cam.operations[0].q.Q201'],
    ['zero hole', (c: Record<string, unknown>) => (first(c, 'operations').holes = [{ entityId: 'e2', center: { x: 0, y: 0 }, r: 0 }]), 'cam.operations[0].holes[0].r'],
  ])('rejects %s', (_name, change, path) => {
    expect(withCam(change)).toEqual({ ok: false, error: { code: 'invalid', path } });
  });

  it('rejects version 2 without CAM data', () => {
    const o = base();
    delete o.cam;
    expect(parseObj(o)).toEqual({ ok: false, error: { code: 'invalid', path: 'cam' } });
  });
});
