/** How a logged channel reads on screen: its unit in the player's own system, and its digits. */

import { NM_PER_LBFT } from '../../../sim/index.js';

/** Digits after the point, by unit: what the sensor or the ECU resolves, not what the maths holds. */
const DIGITS = { rpm: 0, 'λ': 3, '%': 1, '°': 1, '°cam': 1, ms: 2, kPa: 0, V: 2, '°C': 0, 'g/s': 1, hp: 0, Nm: 0, 'lb-ft': 0, bar: 1, s: 2, mm: 1 };

/**
 * @param {ReturnType<typeof import('../../units.js').useUnits>} U
 * @param {string} unit the row's own
 * @returns {{unit: string, to: (v: number) => number, digits: number}}
 */
export function shownAs(U, unit) {
  if (unit === 'psi') return { unit: U.boostUnit, to: U.boost, digits: U.boostDecimals };
  if (unit === 'hp') return { unit: U.wheelUnit, to: U.power, digits: 0 };
  if (unit === 'lb-ft') return { unit: U.torqueUnit, to: U.torque, digits: 0 };
  if (unit === 'Nm') return { unit: U.torqueUnit, to: (nm) => U.torque(nm / NM_PER_LBFT), digits: 0 };
  if (unit === 'lb/min') return { unit: U.massFlowUnit, to: U.massFlow, digits: 2 };
  return { unit, to: (v) => v, digits: /** @type {any} */ (DIGITS)[unit] ?? 1 };
}
