import { holeRefs, newDrillOperation } from '../../cam/drill';
import { circleShape } from '../../geometry/shapes';
import { vec } from '../../geometry/vec';
import { EMPTY_CAM, type CamData, type CycleValues, type DrillCycle, type DrillOperation } from '../../model/cam';

/** Test inputs, as if typed by the user. They are not recommendations. */
export const TEST_Q: Readonly<Record<DrillCycle, CycleValues>> = {
  240: { Q200: 2, Q201: -3, Q211: 0, Q203: 0, Q204: 50, Q342: 0, Q253: 500 },
  200: { Q200: 2, Q201: -20, Q202: 5, Q210: 0, Q203: 0, Q204: 50, Q211: 0, Q395: 0 },
  201: { Q200: 2, Q201: -18.5, Q211: 0, Q208: 0, Q203: 0, Q204: 50 },
  207: { Q200: 5, Q201: -15, Q239: 1.75, Q203: 0, Q204: 50 },
};

/** 4 × Ø12 of the sample part. */
export const FOUR_HOLES = holeRefs(
  [[20, 20], [180, 20], [180, 80], [20, 80]].map(([x, y], i) => ({ ...circleShape(vec(x!, y!), 6), id: `e${i + 6}` })),
);

export const testOperation = (id: string, cycle: DrillCycle, toolId: string, change: Partial<DrillOperation> = {}): DrillOperation => ({
  ...newDrillOperation(id, cycle, FOUR_HOLES),
  toolId,
  coolant: true,
  q: TEST_Q[cycle],
  ...change,
});

/** Complete data for drilling 4 × Ø12 with cycle 200. */
export const TEST_CAM: CamData = {
  ...EMPTY_CAM,
  tncVersion: 17,
  stock: { min: { x: 0, y: 0, z: -20 }, max: { x: 200, y: 100, z: 0 } },
  datum: vec(0, 0),
  safeZ: 100,
  tools: [
    { id: 't1', number: 5, radius: 6, speed: 800, feed: 120 },
    { id: 't2', number: 3, radius: 4, speed: 1500, feed: 100 },
    { id: 't3', number: 12, radius: 6, speed: 250, feed: 80.5 },
    { id: 't4', number: 20, radius: 6, speed: 300, feed: null },
  ],
  operations: [testOperation('o1', 200, 't1')],
};
