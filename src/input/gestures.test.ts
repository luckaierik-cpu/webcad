import { describe, expect, it } from 'vitest';
import type { InputAction, InputMode, PointerSource } from './actions';
import { GestureRecognizer, type PointerSample } from './gestures';
import { TOUCH_CURSOR_OFFSET } from './mapping';

let t = 0;
const s = (
  kind: PointerSample['kind'],
  type: PointerSource,
  x: number,
  y: number,
  extra: Partial<PointerSample> = {},
): PointerSample => ({
  kind,
  id: 1,
  type,
  x,
  y,
  button: kind === 'down' || kind === 'up' ? 0 : -1,
  buttons: kind === 'down' || (kind === 'move' && extra.buttons) ? 1 : 0,
  pressure: 0,
  time: (t += 16),
  ...extra,
});

function rec(mode: InputMode = 'pen') {
  const r = new GestureRecognizer(() => mode);
  const run = (...samples: PointerSample[]): InputAction[] => samples.flatMap((x) => r.handle(x));
  return { r, run };
}
const types = (a: InputAction[]) => a.map((x) => x.type);

describe('pen (default mode)', () => {
  it('hover aims, contact aims, lift picks at lift position', () => {
    const { run } = rec();
    const a = run(
      s('move', 'pen', 10, 10),
      s('down', 'pen', 20, 20, { pressure: 0.3, buttons: 1 }),
      s('move', 'pen', 25, 22, { pressure: 0.5, buttons: 1 }),
      s('up', 'pen', 26, 23),
    );
    expect(types(a)).toEqual(['aim', 'aim', 'aim', 'pick']);
    expect(a[3]).toEqual({ type: 'pick', screen: { x: 26, y: 23 }, source: 'pen', from: null, shift: false });
  });
  it('pressure value is ignored beyond "touching"', () => {
    const { run } = rec();
    const a = run(s('down', 'pen', 0, 0, { pressure: 0.01, buttons: 1 }), s('up', 'pen', 0, 0));
    expect(types(a)).toEqual(['aim', 'pick']);
  });
  it('side button without contact is ignored', () => {
    const { run } = rec();
    expect(run(s('down', 'pen', 0, 0, { button: 2, buttons: 2, pressure: 0 }), s('up', 'pen', 0, 0, { button: 2 }))).toEqual([]);
  });
  it('leaving hover range hides the cursor', () => {
    const { run } = rec();
    expect(types(run(s('move', 'pen', 1, 1), s('leave', 'pen', 1, 1)))).toEqual(['aim', 'leave']);
  });
  it('palm rejection: touches are ignored while the pen touches', () => {
    const { run } = rec();
    const a = run(
      s('down', 'pen', 0, 0, { pressure: 0.5, buttons: 1 }),
      s('down', 'touch', 100, 100, { id: 2 }),
      s('move', 'touch', 200, 200, { id: 2, buttons: 1 }),
      s('up', 'touch', 200, 200, { id: 2 }),
      s('up', 'pen', 0, 0),
    );
    expect(types(a)).toEqual(['aim', 'pick']);
  });
  it('pen contact cancels a finger gesture in progress', () => {
    const { run } = rec();
    const a = run(
      s('down', 'touch', 100, 100, { id: 2 }),
      s('down', 'pen', 0, 0, { pressure: 0.5, buttons: 1 }),
      s('move', 'touch', 200, 200, { id: 2, buttons: 1 }),
      s('up', 'touch', 200, 200, { id: 2 }),
    );
    expect(types(a)).toEqual(['aim']);
  });
});

describe('fingers in pen mode', () => {
  it('one-finger drag pans, including the slop distance; tap does nothing', () => {
    const { run } = rec();
    const a = run(
      s('down', 'touch', 100, 100),
      s('move', 'touch', 105, 100, { buttons: 1 }), // within slop
      s('move', 'touch', 120, 100, { buttons: 1 }),
      s('move', 'touch', 130, 110, { buttons: 1 }),
      s('up', 'touch', 130, 110),
    );
    expect(a).toEqual([
      { type: 'pan', dx: 20, dy: 0 },
      { type: 'pan', dx: 10, dy: 10 },
    ]);
    expect(run(s('down', 'touch', 0, 0), s('up', 'touch', 0, 0))).toEqual([]);
  });
  it('two fingers pinch: pan + zoom around the midpoint, nothing after one finger lifts', () => {
    const { run } = rec();
    const a = run(
      s('down', 'touch', 100, 100, { id: 1 }),
      s('down', 'touch', 200, 100, { id: 2 }),
      s('move', 'touch', 50, 100, { id: 1, buttons: 1 }),
      s('up', 'touch', 50, 100, { id: 1 }),
      s('move', 'touch', 300, 300, { id: 2, buttons: 1 }),
      s('up', 'touch', 300, 300, { id: 2 }),
    );
    expect(a).toHaveLength(2);
    expect(a[0]).toEqual({ type: 'pan', dx: -25, dy: 0 });
    expect(a[1]).toMatchObject({ type: 'zoom', screen: { x: 125, y: 100 } });
    expect((a[1] as { factor: number }).factor).toBeCloseTo(1.5);
  });
});

describe('finger fallback mode', () => {
  it('tap picks at the finger', () => {
    const { run } = rec('finger');
    expect(run(s('down', 'touch', 40, 50), s('up', 'touch', 40, 50))).toEqual([
      { type: 'pick', screen: { x: 40, y: 50 }, source: 'touch', from: null, shift: false },
    ]);
  });
  it('drag aims above the finger, lift picks there', () => {
    const { run } = rec('finger');
    const a = run(s('down', 'touch', 100, 200), s('move', 'touch', 100, 230, { buttons: 1 }), s('up', 'touch', 100, 230));
    expect(a).toEqual([
      {
        type: 'aim',
        screen: { x: 100, y: 230 - TOUCH_CURSOR_OFFSET },
        source: 'touch',
        finger: { x: 100, y: 230 },
        dragFrom: { x: 100, y: 200 - TOUCH_CURSOR_OFFSET },
      },
      {
        type: 'pick',
        screen: { x: 100, y: 230 - TOUCH_CURSOR_OFFSET },
        source: 'touch',
        from: { x: 100, y: 200 - TOUCH_CURSOR_OFFSET },
        shift: false,
      },
    ]);
  });
});

describe('drag start (selection windows)', () => {
  it('pen drag beyond the slop carries its start on move and on lift', () => {
    const { run } = rec();
    const a = run(
      s('down', 'pen', 10, 10, { pressure: 0.5, buttons: 1 }),
      s('move', 'pen', 14, 12, { pressure: 0.5, buttons: 1 }), // within slop
      s('move', 'pen', 60, 40, { pressure: 0.5, buttons: 1 }),
      s('up', 'pen', 60, 40),
    );
    expect(a.map((x) => (x.type === 'aim' ? x.dragFrom : x.type === 'pick' ? x.from : undefined))).toEqual([
      null,
      null,
      { x: 10, y: 10 },
      { x: 10, y: 10 },
    ]);
  });
  it('pen tap (no drag) has no start', () => {
    const { run } = rec();
    const a = run(s('down', 'pen', 10, 10, { pressure: 0.5, buttons: 1 }), s('up', 'pen', 11, 10));
    expect(a[1]).toMatchObject({ type: 'pick', from: null });
  });
  it('mouse click reports Shift', () => {
    const { run } = rec();
    const a = run(s('down', 'mouse', 5, 5, { shift: true }));
    expect(a[1]).toMatchObject({ type: 'pick', shift: true });
  });
});

describe('mouse', () => {
  it('move aims, left button picks', () => {
    const { run } = rec();
    expect(types(run(s('move', 'mouse', 1, 1), s('down', 'mouse', 2, 2)))).toEqual(['aim', 'aim', 'pick']);
  });
  it('middle drag pans; middle double click zooms extents', () => {
    const { run } = rec();
    const a = run(s('down', 'mouse', 0, 0, { button: 1 }), s('move', 'mouse', 10, 5, { buttons: 4 }), s('up', 'mouse', 10, 5, { button: 1 }));
    expect(a[0]).toEqual({ type: 'pan', dx: 10, dy: 5 });
    const b = run(s('down', 'mouse', 0, 0, { button: 1 }), s('up', 'mouse', 0, 0, { button: 1 }), s('down', 'mouse', 0, 0, { button: 1 }));
    expect(types(b)).toEqual(['zoomExtents']);
  });
  it('the first middle press after page load is not a double click', () => {
    const r = new GestureRecognizer(() => 'pen');
    expect(r.handle({ kind: 'down', id: 1, type: 'mouse', x: 0, y: 0, button: 1, buttons: 4, pressure: 0, time: 5 })).toEqual([]);
  });
  it('wheel zooms; negative delta zooms in', () => {
    const { r } = rec();
    const [a] = r.wheel({ x: 5, y: 6 }, -100);
    expect(a).toMatchObject({ type: 'zoom', screen: { x: 5, y: 6 } });
    expect((a as { factor: number }).factor).toBeGreaterThan(1);
  });
});
