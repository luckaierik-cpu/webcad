import type { CycleParam, DrillCycle } from '../model/cam';

/**
 * Drilling cycles as the control expects them: order and names of the parameters from the HEIDENHAIN
 * manual "Programming of Machining Cycles" 34059x-18 (10/2023), pages 78 to 137.
 */
export type CycleField =
  /** Entered by the user. */
  | { readonly q: CycleParam; readonly comment: string; readonly source: 'user'; readonly since?: number }
  /** Q206: feed rate of the tool. */
  | { readonly q: 'Q206'; readonly comment: string; readonly source: 'feed' }
  /** Not a technological value: follows from the fact that the depth is entered. */
  | { readonly q: 'Q343' | 'Q344'; readonly comment: string; readonly source: 'fixed'; readonly value: number };

export interface CycleDef {
  readonly name: string;
  readonly fields: readonly CycleField[];
}

const user = (q: CycleParam, comment: string, since?: number): CycleField => ({ q, comment, source: 'user', since });
const Q200 = user('Q200', 'SET-UP CLEARANCE');
const Q201 = user('Q201', 'DEPTH');
const Q203 = user('Q203', 'SURFACE COORDINATE');
const Q204 = user('Q204', '2ND SET-UP CLEARANCE');
const Q206: CycleField = { q: 'Q206', comment: 'FEED RATE FOR PLNGNG', source: 'feed' };
const Q211 = user('Q211', 'DWELL TIME AT DEPTH');

export const CYCLES: Readonly<Record<DrillCycle, CycleDef>> = {
  240: {
    name: 'CENTERING',
    fields: [
      Q200,
      // 0 = centering to the entered depth Q201; the diameter Q344 has no effect then.
      { q: 'Q343', comment: 'SELECT DIA./DEPTH', source: 'fixed', value: 0 },
      Q201,
      { q: 'Q344', comment: 'DIAMETER', source: 'fixed', value: 0 },
      Q206,
      Q211,
      Q203,
      Q204,
      // Added with software 34059x-16 (cycle manual 34059x-16; not in the manual 34059x-11).
      user('Q342', 'ROUGHING DIAMETER', 16),
      user('Q253', 'F PRE-POSITIONING', 16),
    ],
  },
  200: {
    name: 'DRILLING',
    // Q395 was added with software 34059x-04.
    fields: [Q200, Q201, Q206, user('Q202', 'PLUNGING DEPTH'), user('Q210', 'DWELL TIME AT TOP'), Q203, Q204, Q211, user('Q395', 'DEPTH REFERENCE', 4)],
  },
  201: {
    name: 'REAMING',
    fields: [Q200, Q201, Q206, Q211, user('Q208', 'RETRACTION FEED RATE'), Q203, Q204],
  },
  207: {
    name: 'RIGID TAPPING',
    // No feed rate: the control computes it from the spindle speed and the pitch.
    fields: [Q200, user('Q201', 'DEPTH OF THREAD'), user('Q239', 'THREAD PITCH'), Q203, Q204],
  },
};

/** Parameters of a cycle for a software version; without a version all known ones. */
export const cycleFields = (cycle: DrillCycle, version: number | null): readonly CycleField[] =>
  CYCLES[cycle].fields.filter((f) => version === null || f.source !== 'user' || (f.since ?? 0) <= version);

export const usesFeed = (cycle: DrillCycle): boolean => CYCLES[cycle].fields.some((f) => f.source === 'feed');

/** Largest coordinate, depth or clearance the control accepts (mm). */
export const MAX_COORD = 99999.9999;
/** Smallest step of a value in the program (0.0001 mm); finer digits are not written. */
const STEPS_PER_UNIT = 1e4;
/** The value as it will be written to the program. */
export const toStep = (v: number): number => Math.round(v * STEPS_PER_UNIT) / STEPS_PER_UNIT + 0;
const MAX_DWELL = 3600;
const MAX_PITCH = 99.9999;

export type ParamProblem = 'negative' | 'positive' | 'notNegative' | 'dwell' | 'pitch' | 'depthReference' | 'range';

/**
 * What is wrong with an entered value, or null: the named kind is what the value has to be. Ranges are
 * those of the manual; stricter only where the manual warns or the cycle would do nothing:
 * a depth ≥ 0 (rapid traverse below the surface, or no machining), a zero clearance and a zero infeed.
 */
export function paramProblem(q: CycleParam, value: number): ParamProblem | null {
  const v = toStep(value);
  if (Math.abs(v) > MAX_COORD) return 'range';
  switch (q) {
    case 'Q201':
      return v < 0 ? null : 'negative';
    case 'Q200':
    case 'Q202':
      return v > 0 ? null : 'positive';
    case 'Q204':
    case 'Q208':
    case 'Q253':
    case 'Q342':
      return v >= 0 ? null : 'notNegative';
    case 'Q210':
    case 'Q211':
      return v >= 0 && v <= MAX_DWELL ? null : 'dwell';
    case 'Q239':
      return v !== 0 && Math.abs(v) <= MAX_PITCH ? null : 'pitch';
    case 'Q395':
      return v === 0 || v === 1 ? null : 'depthReference';
    case 'Q203':
      return null;
  }
}
