/**
 * GM's two spark tables and the learned value that moves the engine between them.
 *
 * A Gen III GM computer (P01/P59) holds a high-octane and a low-octane spark table and
 * commands a blend of the two. Knock moves the blend toward the low-octane table and quiet
 * running moves it back. It works beside the live knock retard, which pulls spark at once:
 * the blend is the longer memory, kept from one pull to the next.
 *
 * Sources (docs/realism.md has the links): HP Tuners' help pages for the blend and its
 * direction; stock GM calibrations for the numbers (ecuCoefficients.js).
 *
 * The value here is HP Tuners' "knock learn": 0 runs the high-octane table, 1 the low-octane
 * one. EFILive's "octane scaler" is the same thing counted the other way.
 *
 * It only ever takes spark away from the table on TUNE. What that does to power falls out of
 * the physics: usually less, a little more where the table was typed past best timing.
 */

import { clamp } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { curve, map2, read1, read2 } from './ecuTables.js';

/**
 * The low-octane table's starting shape, as degrees under the main spark table: nothing at
 * light load, most at full load, from stock GM calibrations.
 * @param {number[]} rpmAx
 * @param {number[]} mapAx kPa, ascending
 */
export function stockLowOctaneDrop(rpmAx, mapAx) {
  const byLoad = curve([...E.KNOCK_LEARN_DROP_KPA], (kpa) => E.KNOCK_LEARN_DROP_DEG[E.KNOCK_LEARN_DROP_KPA.indexOf(kpa)]);
  return map2(rpmAx, mapAx, (_, kpa) => Math.round(read1(byLoad, kpa) * 2) / 2);
}

/**
 * Whether this ECU runs the scheme now: a GM Gen III computer, with it switched on, and a
 * learned value to run it on. A preview or the advisor's own pull carries no learned value,
 * so TUNE always judges the main table as typed.
 * @param {object} cal
 * @param {{gmKnockLearn?: boolean}} hw
 * @param {{knockLearn?: number}} cond
 * @returns {boolean}
 */
export function knockLearnActive(cal, hw, cond) {
  return !!hw.gmKnockLearn && !!cal.ignition.knockLearnEnabled && cond.knockLearn != null;
}

/**
 * Spark the blend takes out of the main table at one point, degrees, never negative.
 * @param {object} cal
 * @param {number} learn 0 to 1
 * @param {number} rpm
 * @param {number} loadKpa the load the ECU reads its tables at
 * @returns {number}
 */
export function knockLearnDeg(cal, learn, rpm, loadKpa) {
  if (!(learn > 0) || !cal.ignition.lowOctaneDrop) return 0;
  return clamp(learn, 0, 1) * Math.max(0, read2(cal.ignition.lowOctaneDrop, rpm, loadKpa));
}

/**
 * The learned value after a stretch of running. It moves only inside the learning window;
 * outside it, and for knock retard too small to count, it holds.
 *
 * @param {number} learn 0 to 1
 * @param {{knockRetardDeg: number, rpm: number, mapKpa: number, ectC: number, iatC: number, dt: number}} at
 *   the spark knock control is pulling, what the ECU's sensors read, and the time, s
 * @returns {number}
 */
export function stepKnockLearn(learn, { knockRetardDeg, rpm, mapKpa, ectC, iatC, dt }) {
  const learning = mapKpa >= E.KNOCK_LEARN_MIN_KPA && rpm >= E.KNOCK_LEARN_MIN_RPM && rpm <= E.KNOCK_LEARN_MAX_RPM
    && ectC >= E.KNOCK_LEARN_MIN_ECT_C && iatC >= E.KNOCK_LEARN_MIN_IAT_C && knockRetardDeg <= E.KNOCK_LEARN_MAX_RETARD_DEG;
  if (!learning) return learn;
  const steps = dt / E.KNOCK_LEARN_STEP_S;
  if (knockRetardDeg > E.KNOCK_LEARN_THRESHOLD_DEG) return clamp(learn + (E.KNOCK_LEARN_DOWN_PCT / 100) * steps, 0, 1);
  if (knockRetardDeg > 0) return learn;
  return clamp(learn - (E.KNOCK_LEARN_RECOVER_PCT / 100) * steps, 0, 1);
}
