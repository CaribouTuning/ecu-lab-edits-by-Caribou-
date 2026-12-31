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
 * How far the ECU's film tables are from the port as built: what each would be multiplied by to
 * be right at one temperature. Both 1 on the car as it left the factory.
 * @param {any} fuel the calibration's fuel section
 * @param {{coolantC: number, mapKpa?: number, rpm?: number, injection?: string, ethanol?: number, injectorRatio?: number}} at
 * @returns {{x: number, tau: number}}
 */
export function filmScale(fuel, { coolantC, mapKpa = 60, rpm = E.FILM_REF_RPM, injection = 'port', ethanol = 0, injectorRatio = 1 }) {
  const real = portFilm({ coolantC, mapKpa, rpm, injection, ethanol, injectorRatio });
  const said = ecuFilm(fuel, { ectC: coolantC, mapKpa, rpm, injection });
  return { x: real.X / Math.max(1e-3, said.X), tau: real.tau / said.tau };
}

/**
 * The film after `dt` with `rate` injected throughout, and what reached the cylinder on average.
 * @param {number} film @param {number} rate per second @param {{X: number, tau: number}} f @param {number} dt
 * @returns {{film: number, into: number, share: number, evap: number}} `into` per second, in the
 *   unit of `rate`: `share` of what was injected plus `evap`, what the wall gives back. The two
 *   are apart because the wall still feeds the cylinder with the injectors shut.
 */
export function stepFilm(film, rate, { X, tau }, dt) {
  const keep = Math.exp(-dt / tau);
  const next = film * keep + X * rate * tau * (1 - keep);
  const evap = (film * (1 - keep)) / dt;
  const share = 1 - (X * tau * (1 - keep)) / dt;
  return { film: next, into: share * rate + evap, share, evap };
}

/**
 * The injection rate that puts `want` into the cylinder over the coming step, on the ECU's film.
 * @param {number} film @param {number} want per second @param {{X: number, tau: number}} f @param {number} dt
 */
export function rateFor(film, want, { X, tau }, dt) {
  const gone = 1 - Math.exp(-dt / tau);
  return Math.max(0, (want - (film * gone) / dt) / Math.max(0.1, 1 - (X * tau * gone) / dt));
}

const times = (v) => `×${v.toFixed(2)}`;

/**
 * A throttle move whose mixture went wrong because of the port wall film, off the live log, with
 * the setting that is wrong and the number that puts it right.
 *
 * `filmMiss` on a row is the fuel that reached the cylinder against what the ECU meant to put
 * there, so an air estimate that is off (a job for the VE table) is not blamed on the film.
 * @param {object[]} [log] newest last
 * @param {any} [fuel] the calibration's fuel section
 * @returns {{path: string, side: 'lean'|'rich', opening: boolean, missPct: number, x?: number, tau?: number, text: string}|null}
 */
export function transientAdvice(log = [], fuel = null) {
  const end = log.at(-1)?.t;
  if (!fuel || !(end > 0)) return null;
  const bad = log.filter((r) => r.t > end - E.TRANSIENT_WINDOW_S && r.running && !((r.cut ?? 0) > 0) && r.filmMiss != null
    && Math.abs(r.filmMiss) >= E.TRANSIENT_MISS_PCT && (r.lambdaTarget / r.lambda - 1) * r.filmMiss > 0);
  for (const side of /** @type {('lean'|'rich')[]} */ (['lean', 'rich'])) {
    const rows = bad.filter((r) => (side === 'lean' ? r.filmMiss < 0 : r.filmMiss > 0));
    if (rows.length < E.TRANSIENT_ROWS) continue;
    const w = rows.reduce((a, r) => (Math.abs(r.filmMiss) > Math.abs(a.filmMiss) ? r : a));
    // The throttle opening (or the fuel coming back after a cut) wets the wall; a lift dries it.
    const opening = w.filmComp > 1 || w.aeTable > 1;
    const missPct = Math.abs(w.filmMiss);
    const what = `${opening ? 'Opening the throttle' : 'Closing the throttle'} sent the mixture ${missPct.toFixed(0)}% ${side}`;
    const held = w.filmXScale * w.filmTauScale;
    // More film than the ECU allows for: lean as it builds, rich as it drains. Less: the reverse.
    if ((held > 1) === ((side === 'lean') === opening) && Math.abs(held - 1) >= E.FILM_OFF_BY) {
      return {
        path: 'fuel.filmX', side, opening, missPct, x: w.filmXScale, tau: w.filmTauScale,
        text: `${what}. The port wall holds ${held > 1 ? 'more' : 'less'} fuel than the ECU's wall film tables say, as ${held > 1 ? 'bigger injectors and E85 make it do' : 'it does on smaller injectors or less ethanol than they were set for'}. On TUNE → FUEL, under Wall film, scale Fuel landing on the port wall by ${times(w.filmXScale)} and Wall film evaporation time by ${times(w.filmTauScale)}, then check it again with the engine cold: those numbers are for ${Math.round(w.ect)} °C coolant.`,
      };
    }
    if (side === 'rich' && opening && w.aeTable > w.filmComp) {
      const to = Math.max(0, w.filmComp) / w.aeTable;
      return {
        path: 'fuel.accel', side, opening, missPct,
        text: `${what}. Acceleration enrichment asked for ${w.aeTable.toFixed(0)}% more fuel where the port wall took up ${Math.max(0, w.filmComp).toFixed(0)}%. On TUNE → FUEL, scale Acceleration enrichment by ${times(to)}.`,
      };
    }
    if (!opening && fuel.decelEnlean !== 1 && (fuel.decelEnlean < 1) === (side === 'rich')) {
      return {
        path: 'fuel.decelEnlean', side, opening, missPct,
        text: `${what}. The ECU took out ${fuel.decelEnlean < 1 ? 'only part' : 'more than all'} of the fuel the port wall gave back. On TUNE → FUEL, set Decel enleanment from ${fuel.decelEnlean} to 1.`,
      };
    }
  }
  return null;
}
