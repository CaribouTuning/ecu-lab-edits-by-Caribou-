/**
 * The fuel film on the intake port walls: what the port does, and what the ECU thinks it does.
 *
 * The X-tau model (Aquino, SAE 810494). Of each injection a share X lands on the wall; the film
 * it makes evaporates back over a time tau:
 *
 *     dFilm/dt = X × injected − Film / tau        into the cylinder: (1 − X) × injected + Film / tau
 *
 * THE PORT (`portFilm`) is physics. X and tau move with coolant temperature, manifold pressure
 * and engine speed, and with things a player can change: the fuel in the tank and the size of
 * the injectors. THE ECU (`ecuFilm`) reads its own tables, which describe the car as it left the
 * factory. On that car they are right and a throttle stab stays on mixture. Fit big injectors or
 * fill with E85 and they are wrong until someone retunes them: the tip-in goes lean and the lift
 * goes rich, which is how a tuner finds it.
 *
 * Both are solved exactly over a step (the injection held steady through it), so the film does
 * not depend on how long the step is.
 */

import { clamp } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { curve, map2, read1, read2 } from './ecuTables.js';

const TAU_ECT = Object.freeze({ x: [...E.FILM_ECT_C], z: [...E.FILM_TAU_ECT_S] });
const TAU_MAP = Object.freeze({ x: [...E.FILM_MAP_KPA], z: [...E.FILM_TAU_MAP] });
const X_ECT = Object.freeze({ x: [...E.FILM_ECT_C], z: [...E.FILM_X_ECT] });
const X_MAP = Object.freeze({ x: [...E.FILM_MAP_KPA], z: [...E.FILM_X_MAP] });

/** How engine speed scales tau: faster air over the film carries its vapour away sooner. */
export const filmSpeedFactor = (rpm) => clamp(Math.pow(Math.max(200, rpm) / E.FILM_REF_RPM, -E.FILM_TAU_RPM_EXP), E.FILM_TAU_RPM_MIN, E.FILM_TAU_RPM_MAX);

/** The factory's tables for the share that lands and the time it takes to come back. */
export const stockFilmTables = (rpmAx) => ({
  filmX: map2([...E.FILM_ECT_C], [...E.FILM_MAP_KPA], (ect, kpa) => 100 * read1(X_ECT, ect) * read1(X_MAP, kpa)),
  filmTau: map2([...E.FILM_ECT_C], [...E.FILM_MAP_KPA], (ect, kpa) => read1(TAU_ECT, ect) * read1(TAU_MAP, kpa)),
  filmTauRpm: curve(rpmAx, (rpm) => filmSpeedFactor(rpm)),
});

/** A direct injector wets no port, only a little of the crown and liner; a port kit wets the
 *  ports with the share of fuel it carries. */
const wallShare = (injection, portShare) => (injection === 'direct' ? E.FILM_DIRECT_SHARE + (1 - E.FILM_DIRECT_SHARE) * portShare : 1);

/**
 * What the port really does.
 * @param {{coolantC: number, mapKpa: number, rpm: number, injection: string, portShare?: number,
 *   ethanol?: number, injectorRatio?: number}} at `ethanol` its share of the fuel, 0-1;
 *   `injectorRatio` the flow of the injectors fitted over the factory's
 * @returns {{X: number, tau: number}}
 */
export function portFilm({ coolantC, mapKpa, rpm, injection, portShare = 0, ethanol = 0, injectorRatio = 1 }) {
  const cold = clamp((E.FILM_WARM_C - coolantC) / E.FILM_COLD_SPAN_C, 0, 1);
  const X = wallShare(injection, portShare) * read1(X_ECT, coolantC) * read1(X_MAP, mapKpa)
    * (1 + ethanol * (E.FILM_X_ETHANOL_WARM + E.FILM_X_ETHANOL_COLD * cold))
    * Math.pow(clamp(injectorRatio, 0.5, 6), E.FILM_X_INJECTOR_EXP);
  const tau = read1(TAU_ECT, coolantC) * read1(TAU_MAP, mapKpa) * filmSpeedFactor(rpm)
    * (1 + ethanol * (E.FILM_TAU_ETHANOL_WARM + E.FILM_TAU_ETHANOL_COLD * cold));
  return { X: clamp(X, 0, E.FILM_X_MAX), tau };
}

/**
 * What the ECU believes, off its own tables and sensors. It knows whether its engine injects into
 * the port, and the share it sends a port kit.
 * @param {any} fuel the calibration's fuel section
 * @param {{ectC: number, mapKpa: number, rpm: number, injection: string, portShare?: number}} at
 * @returns {{X: number, tau: number}}
 */
export function ecuFilm(fuel, { ectC, mapKpa, rpm, injection, portShare = 0 }) {
  return {
    X: clamp(wallShare(injection, portShare) * read2(fuel.filmX, ectC, mapKpa) / 100, 0, E.FILM_X_MAX),
    tau: Math.max(0.01, read2(fuel.filmTau, ectC, mapKpa) * read1(fuel.filmTauRpm, rpm)),
  };
}

/**
 * The film after `dt` with `rate` injected throughout, and what reached the cylinder on average.
 * @param {number} film @param {number} rate per second @param {{X: number, tau: number}} f @param {number} dt
 * @returns {{film: number, into: number}} `into` per second, in the unit of `rate`
 */
export function stepFilm(film, rate, { X, tau }, dt) {
  const keep = Math.exp(-dt / tau);
  const next = film * keep + X * rate * tau * (1 - keep);
  return { film: next, into: Math.max(0, rate + (film - next) / dt) };
}

/**
 * The injection rate that puts `want` into the cylinder over the coming step, on the ECU's film.
 * @param {number} film @param {number} want per second @param {{X: number, tau: number}} f @param {number} dt
 */
export function rateFor(film, want, { X, tau }, dt) {
  const gone = 1 - Math.exp(-dt / tau);
  return Math.max(0, (want - (film * gone) / dt) / Math.max(0.1, 1 - (X * tau * gone) / dt));
}
