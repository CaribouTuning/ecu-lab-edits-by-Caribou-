/**
 * The factory's full-load spark: how far under the physics' best a maker's own calibration
 * sits, engine by engine.
 *
 * A production spark table is not a dyno tune. It has to survive the worst fuel sold as the
 * grade on the filler cap, a hot day, carbon on the pistons, and an engine at the loose end
 * of its build, for the length of a warranty, so its maker leaves timing under best torque
 * and under the knock limit. That reserve is what a tuner finds on the dyno. Without it a
 * stock engine starts as a finished tune, with nothing left to learn or gain.
 *
 * NOTHING HERE ADDS POWER. A plan only ever LOWERS the spark the physics would allow.
 */

import { interp1 } from './math.js';
import { FACTORY_SPARK_NA } from './factorySparkNa.js';
import { FACTORY_SPARK_TURBO } from './factorySparkTurbo.js';

/**
 * @typedef {object} FactorySpark
 * @property {{rpm: number[], kpa: number[], deg: number[][]}} [fullLoad] the maker's own
 *   full-load spark, degrees BTDC, one row a manifold pressure (absolute kPa, ascending), where a
 *   stock table or logs of stock cars give it
 * @property {{rpm: number[], deg: number[]}} [reserve] otherwise, how far under the lower of
 *   best torque and the knock limit it sits, degrees, by rpm
 * @property {'validated'|'logged'|'reported'|'family'|'estimate'} confidence as factoryFuel.js;
 *   `estimate`: no figure for this engine was found, and the note says what it rests on
 * @property {string[]} sources
 * @property {string} note
 */

/** @type {Record<string, FactorySpark>} */
export const FACTORY_SPARK = { ...FACTORY_SPARK_NA, ...FACTORY_SPARK_TURBO };

/**
 * The most spark the factory calibration holds at a full-load cell.
 * @param {FactorySpark|undefined} plan
 * @param {number} rpm
 * @param {number} kpa manifold pressure, absolute
 * @param {number} bestDeg the lower of best torque and the knock limit there
 * @returns {number} degrees BTDC; never above `bestDeg`
 */
export function factorySparkAt(plan, rpm, kpa, bestDeg) {
  if (!plan) return bestDeg;
  if (plan.fullLoad) {
    const { rpm: x, kpa: y, deg } = plan.fullLoad;
    return Math.min(bestDeg, interp1(y, deg.map((row) => interp1(x, row, rpm)), kpa));
  }
  if (plan.reserve) return bestDeg - Math.max(0, interp1(plan.reserve.rpm, plan.reserve.deg, rpm));
  return bestDeg;
}
