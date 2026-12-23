/**
 * Software versions of the TNC 640 (34059x-NN) whose cycle parameters are known from the HEIDENHAIN
 * cycle manuals. The numbering jumps from 11 to 16 (Klartext manual 34059x-18, chapter 1.2: HEIDENHAIN
 * changed the version schema with version 16), so 12 to 15 are not offered.
 */
export const TNC_VERSIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17, 18];

export const isKnownTncVersion = (v: number | null): v is number => v !== null && TNC_VERSIONS.includes(v);

/** Tool numbers accepted by TOOL CALL (0 is the zero tool, it cannot be used for machining). */
export const TOOL_NUMBER_MAX = 32767;
