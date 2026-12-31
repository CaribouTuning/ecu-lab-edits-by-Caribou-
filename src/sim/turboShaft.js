/**
 * The turbo's shaft as a flywheel: what it costs to bring it up to speed.
 *
 * A compressor makes pressure by tip speed, so every psi of boost is a shaft speed and every
 * shaft speed is kinetic energy the turbine has to put in first. The turbine's power beyond what
 * the compressor is using at that moment is all there is to do it with:
 *
 *   dE/dt = P_turbine - P_compressor        E = 1/2 J w^2
 *
 * The compressor's specific work is dh = psi U^2 (its tip speed U = w r, its work coefficient
 * psi), so E = 1/2 (J / r^2) dh / psi: the shaft's energy follows from the pressure ratio with no
 * speed to solve for, and one figure, J / r^2, says how heavy a rotor is to spin.
 *
 * A dyno ramps the engine through its speeds at a set rate and does not wait for the shaft, and
 * a car waits even less: both spend this energy (sweep.js, ecu/liveEcu.js, live.js). Only an
 * engine held at one speed sees the steady balance.
 */

import { GAMMA_EXP, PSI_TO_KPA } from './constants.js';
import { COEFF } from './coefficients.js';

/**
 * The rotor's equivalent mass at the compressor's tip, kg: J / r^2, all shafts together.
 * @param {{inertiaScale?: number, count?: number}} turbine
 * @returns {number}
 */
export const rotorMassKg = (turbine) => COEFF.ROTOR_MASS_KG * (turbine?.inertiaScale ?? 1) * (turbine?.count ?? 1);

/**
 * The compressor's tip speed at a boost pressure, m/s, squared: U^2 = dh / psi.
 * @param {number} boostPsi @param {number} intakeK @param {number} baroKpa
 */
function tipSpeedSq(boostPsi, intakeK, baroKpa) {
  const pressureRatio = 1 + (Math.max(0, boostPsi) * PSI_TO_KPA) / baroKpa;
  const specificWork = (COEFF.CP_AIR * intakeK * (Math.pow(pressureRatio, GAMMA_EXP) - 1)) / COEFF.ROTOR_REF_EFF;
  return specificWork / COEFF.COMPRESSOR_WORK_COEFF;
}

/**
 * How much of its best efficiency the turbine works at, 0-1, from its blade speed ratio: the
 * blades' speed over the speed the gas would reach expanding freely. Best at
 * TURBINE_BEST_BLADE_SPEED, a parabola through zero at standstill. A turbo that has not spun up
 * has its blades far slower than the gas, so it is at its worst just when it has the most to do.
 * @param {{boostPsi: number, intakeK: number, baroKpa: number, jetWorkJkg: number}} at
 *   `jetWorkJkg` the ideal work in each kg of exhaust
 * @returns {number}
 */
export function bladeSpeedFactor({ boostPsi, intakeK, baroKpa, jetWorkJkg }) {
  if (!(jetWorkJkg > 0)) return 0;
  const tip = Math.max(COEFF.ROTOR_COAST_TIP_MS, Math.sqrt(tipSpeedSq(boostPsi, intakeK, baroKpa)));
  const ratio = (tip * COEFF.TURBINE_TO_COMPRESSOR_DIA) / Math.sqrt(2 * jetWorkJkg);
  const off = 1 - ratio / COEFF.TURBINE_BEST_BLADE_SPEED;
  return Math.max(0, 1 - off * off);
}

/**
 * The shaft's kinetic energy at a boost pressure, J.
 * @param {object} turbine a TURBINE_OPTS entry, counted
 * @param {number} boostPsi
 * @param {number} intakeK compressor inlet temperature
 * @param {number} baroKpa
 * @returns {number}
 */
export function shaftEnergyJ(turbine, boostPsi, intakeK, baroKpa) {
  return 0.5 * rotorMassKg(turbine) * tipSpeedSq(boostPsi, intakeK, baroKpa);
}
