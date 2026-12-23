import { describe, expect, it } from 'vitest';
import {
  EMPTY_CAM,
  isEmptyCam,
  isToolUsed,
  moveOperation,
  nextCamId,
  putOperation,
  putTool,
  removeOperation,
  removeTool,
  type CamTool,
  type Operation,
} from './cam';

const tool = (id: string): CamTool => ({ id, number: null, radius: null, speed: null, feed: null });
const op = (id: string, toolId: string | null = null): Operation => ({ id, kind: 'drill', cycle: 200, toolId, coolant: null, holes: [], q: {} });

describe('cam data', () => {
  it('is empty at first, with no technological values', () => {
    expect(isEmptyCam(EMPTY_CAM)).toBe(true);
    expect(EMPTY_CAM.tncVersion).toBeNull();
    expect(isEmptyCam({ ...EMPTY_CAM, tncVersion: 17 })).toBe(false);
    expect(isEmptyCam(putTool(EMPTY_CAM, tool('t1')))).toBe(false);
  });
  it('allocates ids above the highest used one', () => {
    expect(nextCamId([], 't')).toBe('t1');
    expect(nextCamId([tool('t2'), tool('t9'), tool('foreign')], 't')).toBe('t10');
  });
  it('adds and replaces without touching the input', () => {
    const a = putTool(EMPTY_CAM, tool('t1'));
    const b = putTool(a, { ...tool('t1'), number: 5 });
    expect(EMPTY_CAM.tools).toHaveLength(0);
    expect(a.tools[0]!.number).toBeNull();
    expect(b.tools).toEqual([{ ...tool('t1'), number: 5 }]);
  });
  it('removing a tool leaves its operations without a tool', () => {
    let c = putOperation(putOperation(putTool(EMPTY_CAM, tool('t1')), op('o1', 't1')), op('o2', 't2'));
    expect(isToolUsed(c, 't1')).toBe(true);
    c = removeTool(c, 't1');
    expect(c.tools).toHaveLength(0);
    expect(c.operations.map((o) => o.toolId)).toEqual([null, 't2']);
  });
  it('reorders and removes operations; moving past the ends does nothing', () => {
    const c = [op('o1'), op('o2'), op('o3')].reduce(putOperation, EMPTY_CAM);
    const ids = (d: typeof c) => d.operations.map((o) => o.id).join();
    expect(ids(moveOperation(c, 'o3', -1))).toBe('o1,o3,o2');
    expect(ids(moveOperation(c, 'o1', 1))).toBe('o2,o1,o3');
    expect(moveOperation(c, 'o1', -1)).toBe(c);
    expect(moveOperation(c, 'o3', 1)).toBe(c);
    expect(moveOperation(c, 'nope', 1)).toBe(c);
    expect(ids(removeOperation(c, 'o2'))).toBe('o1,o3');
  });
});
