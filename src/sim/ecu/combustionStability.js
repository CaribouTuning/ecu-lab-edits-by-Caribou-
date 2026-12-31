/**
 * How much the work of one combustion differs from the next when the charge is too dilute.
 *
 * A flame in a thin or heavily diluted charge burns slowly and unevenly: one cycle burns well,
 * the next only in part. The crankshaft feels it as torque that wanders, which at idle, where
 * there is little speed to smooth it, is an engine that hunts and shakes. What dilutes the
 * charge is counted together as the GAS-FUEL RATIO: air and last cycle's exhaust, by mass, to
 * fuel. An idle holds a fifth to a quarter exhaust, so it reaches the limit at a much richer
 * mixture than a loaded engine does.
 *
 * SOURCE for the limits: the abstract of N.M. Brown's PhD thesis (University of Nottingham,
 * eprints.nottingham.ac.uk/10821): at best spark timing combustion was stable with a gas-fuel
 * ratio under 24, burned gas under 0.27 and an air-fuel ratio over 9; its literature review puts
 * the variation drivers begin to feel at a coefficient of variation of about 10%.
 * ESTIMATES: how the variation grows either side of that limit, and its ceiling. The thesis'
 * introduction only says it grows fast ("rapid decay") past about 25.
 */

import { clamp } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';

/**
 * Air and burned gas in the cylinder to fuel, by mass, on gasoline's scale (14.7 at lambda 1)
 * so that every fuel is judged by its lambda.
 * @param {number} lambda @param {number} residualFrac burned gas, share of the whole charge
 * @returns {number}
 */
export function gasFuelRatio(lambda, residualFrac) {
  const afr = 14.7 * lambda;
  const r = clamp(residualFrac, 0, 0.8);
  return afr + ((afr + 1) * r) / (1 - r);
}

/**
 * Cycle-to-cycle variation of the work done, over what a healthy engine has, as a standard
 * deviation (share of the indicated work). Zero for a healthy mixture, at idle too.
 * @param {number} lambda @param {number} residualFrac
 * @returns {number}
 */
export function combustionScatter(lambda, residualFrac) {
  const thin = gasFuelRatio(lambda, residualFrac) - E.STABLE_GFR_LIMIT;
  const rich = E.STABLE_RICH_AFR_LIMIT - 14.7 * lambda;
  const past = Math.max(thin / E.STABLE_GFR_SPAN, rich / E.STABLE_RICH_AFR_SPAN);
  return clamp(E.STABLE_LIMIT_COV * (past < 0 ? 1 + past : 1 + past * E.UNSTABLE_COV_GROWTH), 0, E.UNSTABLE_COV_MAX);
}
