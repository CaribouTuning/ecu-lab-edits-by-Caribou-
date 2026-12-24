/**
 * The charge index the datalog reports: a plain description of how full the cylinder
 * is, used in the datalog and in the exhaust-flow term.
 *
 * The knock limit and MBT are not here. They are solved from an integrated pressure
 * trace in `cycle.js` (`knockLimitedSpark`, `mbtFromBurn`), so octane, compression,
 * charge temperature, boost, mixture, head material and cylinder size all reach them
 * through the physics rather than as corrections in degrees.
 */

import { BARO_KPA } from './constants.js';

/**
 * How full the cylinder is, relative to a perfectly filled one at sea level.
 *
 * @param {number} veActual TRUE cylinder filling, percent
 * @param {number} mapKpa manifold absolute pressure, kPa
 * @returns {number} charge index; 1.0 is 100% VE at one atmosphere
 */
export function chargeIndexOf(veActual, mapKpa) {
  return (veActual / 100) * (mapKpa / BARO_KPA);
}

/**
 * The mixture an engine is most prone to knock at, on gasoline's AFR scale (lambda 0.90).
 *
 * Knock is worst a little RICH of stoichiometric, not lean of it: the charge releases most heat
 * and burns fastest there. Engines measured it at lambda 0.87-0.89 for primary reference fuels
 * and never at stoichiometric for any gasoline (Hoth and Kolodziej, OSTI 1880351), and at
 * 0.86-0.94 (Almaleki et al. 2023, UCL Discovery 10167792). The cycle model puts it at about
 * 13.2:1 on a stock V6, a V8, a turbo four and a turbo boxer. Advice text reads it from here;
 * the physics does not.
 */
export const KNOCK_PRONE_AFR = 13.25;

/** How much faster the cycle model's knock limit climbs lean of KNOCK_PRONE_AFR than rich of it:
 *  read off mixture sweeps of the same four engines, for the wording of advice only. */
const LEAN_SIDE_STEEPNESS = 1.6;

/**
 * Whether a charge at `afr` knocks sooner than the same charge at the richer `ref`. The knock
 * limit falls toward KNOCK_PRONE_AFR from either side, and climbs away from it faster on the
 * lean side (LEAN_SIDE_STEEPNESS), so the mixture nearer to it by that measure knocks first. A charge well lean of it burns slower and knocks later, while its
 * exhaust runs hotter: lean is no less harmful, but knock is not what it does.
 * @param {number} afr delivered mixture
 * @param {number} ref the mixture it is compared with
 * @returns {boolean}
 */
export function leanKnocksSooner(afr, ref) {
  const away = (a) => (a > KNOCK_PRONE_AFR ? (a - KNOCK_PRONE_AFR) * LEAN_SIDE_STEEPNESS : KNOCK_PRONE_AFR - a);
  return afr > ref && away(afr) < away(ref);
}
