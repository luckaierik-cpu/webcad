/** Central numeric tolerances. Never hard-code epsilons elsewhere. */

/** Length tolerance for algebraic degeneracy checks (mm). */
export const EPS_LEN = 1e-9;
/** Two points closer than this are considered identical (mm). */
export const EPS_POINT = 1e-6;
/** Angular tolerance (radians). */
export const EPS_ANGLE = 1e-12;
/** Relative tolerance for dimensionless quantities (sines, ratios). */
export const EPS_REL = 1e-12;
/** Tolerance for dimensionless curve parameters (see geometry/curve.ts). */
export const EPS_PARAM = 1e-12;
/** Angular tolerance for direction decisions that must ignore rounding noise (text readability). */
export const EPS_DIR = 1e-9;
/** Bulges smaller than this use the leading term of the segment area (the exact formula loses digits). */
export const EPS_BULGE = 1e-4;
/** Circles whose diameters differ by at most this belong to one hole size (mm). */
export const TOL_DIAMETER = 1e-3;
/** Two free ends up to this far apart are reported as a gap, further apart as two loose ends (mm). */
export const MAX_GAP = 1;
