/**
 * Who decides how much air a cylinder gets: the throttle blade, the intake valve's lift, or both.
 *
 * On an ordinary engine the blade does all of it, and manifold pressure IS the load. An engine
 * with variable intake lift (lift.js) is asked for an amount of air instead. The ECU works in
 * three steps, and so does this file:
 *
 * 1. REQUEST. The pedal asks for a filling (`requestLoadKpa`): the share of this engine's
 *    full-load air that the same opening would pass on a plain throttle, so a pedal position
 *    means the same thing on every engine in the app.
 * 2. TARGETS. The ECU's tables give the lift and the cam phase for that request (`liftTargets`).
 * 3. THE REST. The blade makes up whatever the valves leave (`solveAirState`): it closes until
 *    the cylinder traps the air asked for. Valves that already hold the air back leave the blade
 *    open and the manifold near atmosphere, which is where the pumping loss goes; valves set too
 *    small cannot trap it even with the blade wide open, and the torque is missing.
 *
 * THE LOAD AXIS. With the blade open, manifold pressure no longer says how hard the engine is
 * working: it reads 90 kPa cruising and 98 flat out. The tables of such an engine are therefore
 * read by the air itself, as the calculated load of SAE J1979 (OBD-II PID 04): airflow now over
 * the airflow the engine makes at full throttle at this speed, from the air meter. It is carried
 * in the tables' own unit, so 100% sits at sea-level pressure (101.3) and the rows keep their
 * places. On an engine with a plain throttle that number and manifold pressure say the same thing.
 */

import { BARO_KPA, R_AIR } from '../constants.js';
import { AMBIENT_K } from '../constants.js';
import { orificeFlow } from '../breathing.js';
import { camStateOf, liftRangeOf } from '../lift.js';
import { clamp } from '../math.js';
import { inletDropKpa, throttleAreaM2, throttledMapKpa } from '../throttle.js';
import { read1, read2 } from './ecuTables.js';
import { ambientVeScale, phaserRangeOf, burnedAtPhase, valveLossAtPhase, veAtPhase, veOnTheDay } from './vvt.js';

/** A request this close to full load is full load: the blade goes to its stop. */
const WIDE_OPEN_LOAD_KPA = 0.995 * BARO_KPA;

/**
 * The filling a pedal opening asks for, on the load axis (kPa, full load = BARO_KPA).
 * @param {{throttleFrac: number, refKpa: number, rpm: number, boreM: number, displacementL: number}} at
 *   `refKpa`: the engine's full-load filling at this speed (VE x manifold pressure, kPa)
 * @returns {number}
 */
export function requestLoadKpa({ throttleFrac, refKpa, rpm, boreM, displacementL }) {
  const ve = refKpa / BARO_KPA;
  const engineFlowAt = (m) => ve * (displacementL / 1000) * ((m * 1000) / (R_AIR * AMBIENT_K)) * (rpm / 120);
  const mapAt = (f) => throttledMapKpa({ throttleFrac: f, boreM, engineFlowAt });
  if (throttleFrac >= 1) return BARO_KPA;
  return BARO_KPA * Math.min(1, mapAt(throttleFrac) / mapAt(1));
}

/**
 * Lift and intake phase the ECU asks for at a load, inside what the parts allow: the lift range,
 * the phaser's range, and the earliest the intake valve may open before it meets the piston
 * (long lobes and full advance do not fit together).
 * @param {{vvtCal: any, cfg: any, rpm: number, loadKpa: number}} at
 * @returns {{lift: number, intakeAdvDeg: number}}
 */
export function liftTargets({ vvtCal, cfg, rpm, loadKpa }) {
  const mech = liftRangeOf(cfg.lift);
  const c = vvtCal.lift;
  const lift = clamp(read2(c.target, rpm, loadKpa), Math.max(mech.min, c.min ?? mech.min), Math.min(mech.max, c.max ?? mech.max));
  return { lift, intakeAdvDeg: allowedAdvance(cfg, lift, read2(vvtCal.intakeTarget, rpm, loadKpa)) };
}

/** An intake advance held to the phaser's range and to the valve-to-piston limit at this lift. */
export function allowedAdvance(cfg, lift, advDeg) {
  const top = phaserRangeOf(cfg).intake;
  if (cfg.lift.type !== 'continuous' || cfg.lift.maxOpenBtdc == null || cfg.iclDeg == null) return clamp(advDeg, 0, top);
  return clamp(advDeg, 0, Math.min(top, cfg.lift.maxOpenBtdc + cfg.iclDeg - 2 * lift));
}

/**
 * @typedef {object} AirState
 * @property {number} mapKpa manifold pressure the blade settles at
 * @property {number} ve true filling against that pressure, percent
 * @property {number} fillKpa VE x manifold pressure, kPa: the air each cylinder holds
 * @property {number} airLoadKpa the same as calculated load on the tables' axis
 * @property {number} bladeFrac throttle blade opening, 0..1
 * @property {boolean} short the valves could not trap what was asked with the blade wide open
 * @property {{intakeAdvDeg: number, exhaustRetDeg: number, lift?: number, ivcAbdcDeg?: number, overlapDeg?: number}} cam
 */

/**
 * The blade's answer: the manifold pressure at which the cylinder, with its valves set as they
 * are, traps the air asked for.
 *
 * @param {object} at
 * @param {any} at.cfg engine config
 * @param {any[]} at.breathing `veTruthByPhaseFor`'s result
 * @param {{lift: number, intakeAdvDeg: number, exhaustRetDeg?: number}} at.valves where the valves are
 * @param {number} at.requestKpa load asked for, on the load axis
 * @param {number} at.refKpa full-load filling at this speed, kPa
 * @param {number} at.rpm
 * @param {{boreM: number, displacementL: number, coldAirIntake?: boolean}} at.body the throttle body and engine it feeds
 * @param {{ambientK: number, baroKpa: number}} [at.env]
 * @param {boolean} [at.boosted] a load above full may be met by pressure above atmosphere
 * @param {number|null} [at.bladeMaxFrac] a blade held shut by a limiter or a limp mode
 * @returns {AirState}
 */
export function solveAirState({ cfg, breathing, valves, requestKpa, refKpa, rpm, body, env, boosted = false, bladeMaxFrac = null }) {
  const baro = env?.baroKpa ?? BARO_KPA;
  const inletK = env?.ambientK ?? AMBIENT_K;
  const veAt = (m) => veOnTheDay(breathing, rpm, m, valves.intakeAdvDeg, env, valves.lift);
  const flowAt = (m) => (veAt(m) / 100) * (body.displacementL / 1000) * ((m * 1000) / (R_AIR * inletK)) * (rpm / 120);
  const plate = { boreM: body.boreM, coldAirIntake: !!body.coldAirIntake, baroKpa: baro, inletK, engineFlowAt: flowAt };
  const wide = throttledMapKpa({ ...plate, throttleFrac: bladeMaxFrac ?? 1 });
  // The day's thinner or hotter air carries less for the same request.
  const day = (baro / BARO_KPA) * ambientVeScale(env);
  const want = refKpa * day * (requestKpa / BARO_KPA);
  const fillAt = (m) => (veAt(m) * m) / 100;
  let mapKpa = wide;
  let short = false;
  if (requestKpa < WIDE_OPEN_LOAD_KPA || requestKpa > BARO_KPA + 1) {
    const most = fillAt(wide);
    if (most > want || (boosted && requestKpa > BARO_KPA + 1)) {
      let lo = most > want ? 3 : wide; let hi = most > want ? wide : 600;
      for (let i = 0; i < 24; i += 1) { const mid = (lo + hi) / 2; if (fillAt(mid) < want) lo = mid; else hi = mid; }
      mapKpa = (lo + hi) / 2;
    } else short = requestKpa < WIDE_OPEN_LOAD_KPA && most < 0.98 * want;
  }
  const ve = veAt(mapKpa);
  const fillKpa = (ve * mapKpa) / 100;
  return {
    mapKpa, ve, fillKpa, short,
    airLoadKpa: (BARO_KPA * fillKpa) / (refKpa * day),
    bladeFrac: mapKpa >= wide ? (bladeMaxFrac ?? 1) : bladeFor({ flow: flowAt(mapKpa), mapKpa, body, baro, inletK }),
    cam: camStateOf(cfg, { intakeAdvDeg: valves.intakeAdvDeg, exhaustRetDeg: valves.exhaustRetDeg ?? 0 }, valves.lift),
  };
}

/** The opening that passes a flow into a manifold pressure: throttle.js's plate, solved for its angle. */
function bladeFor({ flow, mapKpa, body, baro, inletK }) {
  const up = baro - inletDropKpa(flow, body.boreM, !!body.coldAirIntake, inletK, baro);
  const perArea = orificeFlow(1, up * 1000, inletK, mapKpa * 1000);
  if (!(perArea > 0)) return 1;
  const need = flow / perArea;
  let lo = 0; let hi = 1;
  for (let i = 0; i < 20; i += 1) { const mid = (lo + hi) / 2; if (throttleAreaM2(mid, body.boreM) < need) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * Where the lift mechanism ends up for a target. Without power the VVEL motor lets the control
 * shaft fall back to its smallest angle; with its position sensor lost the module holds it at one
 * fixed angle (Nissan's G37 service manual, EC section, fail-safe table: P1090/P1091 and P1089).
 * The angle it holds is not published: a third of the range is an estimate.
 * @param {any} cfg @param {number} target @param {string|null|undefined} fault
 */
export function liftUnderFault(cfg, target, fault) {
  if (!fault) return target;
  const { min, max } = liftRangeOf(cfg.lift);
  return fault === 'sensor' ? min + (max - min) / 3 : min;
}

/** A filling as calculated load on the tables' axis, on the day's own air.
 * @param {number} ve percent @param {number} mapKpa @param {number} refKpa @param {any} [env] */
export const airLoadOf = (ve, mapKpa, refKpa, env) => (BARO_KPA * ve * mapKpa) / 100 / (refKpa * ((env?.baroKpa ?? BARO_KPA) / BARO_KPA) * ambientVeScale(env));

/** Whether this engine's air is decided this way: the parts and the tables for it are both there. */
export const hasLiftControl = (cfg, vvtCal) => !!(cfg?.lift && vvtCal?.lift);

/**
 * The load a logged point ran at, on the tables' axis: its air on an engine that meters air by
 * valve lift, its manifold pressure on every other.
 * @param {any} p a pull's point
 */
export const loadOfPoint = (p) => p.airLoad ?? p.map;

/**
 * What a load row means to the engine: the manifold pressure it runs there, its cam state, and
 * its breathing at any pressure with the valves as they are. On an engine with a plain throttle
 * the row is the pressure.
 * @param {any} veAt a breathing curve from `scheduledVeAt`
 * @param {number} rpm @param {number} loadKpa
 * @returns {{mapKpa: number, cam: any, veAt: (kpa: number) => number}}
 */
export function manifoldAt(veAt, rpm, loadKpa) {
  const s = veAt?.stateAt?.(rpm, loadKpa);
  return s ? { mapKpa: s.mapKpa, cam: s.cam, veAt: s.veAtMap } : { mapKpa: loadKpa, cam: null, veAt: (m) => veAt(rpm, m) };
}

/** The full-load filling the ECU holds for a speed, kPa. @param {any} vvtCal @param {number} rpm */
export const refAirKpa = (vvtCal, rpm) => Math.max(5, read1(vvtCal.lift.refAir, rpm));

/**
 * The engine at a load row of its tables, on the standard day with the ECU's own targets: what a
 * cell of the VE, spark or fuel table describes.
 * @param {{cfg: any, breathing: any[], vvtCal: any, body: any}} engine
 * @param {number} rpm @param {number} loadKpa
 * @returns {AirState & {valveLossKpa: number, burnedRatio: number|null, veAtMap: (kpa: number) => number}}
 */
export function airStateAtLoad({ cfg, breathing, vvtCal, body }, rpm, loadKpa) {
  const valves = liftTargets({ vvtCal, cfg, rpm, loadKpa });
  const s = solveAirState({ cfg, breathing, valves, requestKpa: loadKpa, refKpa: refAirKpa(vvtCal, rpm), rpm, body, boosted: loadKpa > BARO_KPA + 1 && !!body.boosted });
  return { ...s, veAtMap: (m) => veAtPhase(breathing, rpm, m, valves.intakeAdvDeg, valves.lift), valveLossKpa: valveLossAtPhase(breathing, rpm, s.mapKpa, valves.intakeAdvDeg, valves.lift),
    burnedRatio: burnedAtPhase(breathing, rpm, s.mapKpa, { ...valves, exhaustRetDeg: s.cam?.exhaustRetDeg ?? 0 }) };
}
