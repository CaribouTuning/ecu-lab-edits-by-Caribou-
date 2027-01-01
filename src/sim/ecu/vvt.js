/**
 * Variable valve timing: cam phasers, and what moving a camshaft does.
 *
 * A phaser rotates the camshaft relative to the crank, so every event on that cam moves
 * together by the same angle. Advancing the INTAKE cam closes the intake valve earlier —
 * better trapping at low speed, where the charge has no momentum to keep filling after
 * BDC, and worse at high speed, where it does — and opens it earlier, into the exhaust
 * stroke, which adds overlap. Retarding the EXHAUST cam holds the exhaust valve open
 * later, also adding overlap, and opens it later on the power stroke, so the gas does
 * more work on the piston before it leaves.
 *
 * Those effects are modelled where they physically live: IVC and overlap in the cycle
 * (`cycleInputsFor`'s `cam`), the breathing curve in `computeHardwareVE`'s phase
 * inputs. Nothing here adds torque — the phaser only moves valve events.
 */

import { COEFF } from '../coefficients.js';
import { AMBIENT_K, BARO_KPA } from '../constants.js';
import { clamp, interp1, interp2 } from '../math.js';
import { read2 } from './ecuTables.js';

/** Most a phaser can move each cam from its parked position, crank degrees. */
export const VVT_AUTHORITY = { intake: 50, exhaust: 30 };

/** Intake phases the breathing curve is solved at; points between interpolate. */
export const VE_PHASE_SAMPLES = [0, 10, 20, 30, 40, 50];

/** Spacing of the intake phases the breathing curve is solved at, crank degrees. */
const PHASE_STEP_DEG = 10;

/**
 * How far this engine's phasers move each cam from its parked position, crank degrees: the
 * engine's own published range where its preset names one (`intakePhaserDeg`,
 * `exhaustPhaserDeg`), otherwise {@link VVT_AUTHORITY}.
 *
 * @param {{intakePhaserDeg?: number, exhaustPhaserDeg?: number}|null|undefined} cfg engine config
 * @returns {{intake: number, exhaust: number}}
 */
export function phaserRangeOf(cfg) {
  return {
    intake: cfg?.intakePhaserDeg ?? VVT_AUTHORITY.intake,
    exhaust: cfg?.exhaustPhaserDeg ?? VVT_AUTHORITY.exhaust,
  };
}

/**
 * The intake phases this engine's breathing is solved at: every {@link PHASE_STEP_DEG} from
 * parked to the end of its phaser's range (with the default range, {@link VE_PHASE_SAMPLES}).
 *
 * @param {{intakePhaserDeg?: number}|null|undefined} cfg engine config
 * @returns {number[]}
 */
export function phaseSamplesOf(cfg) {
  const n = Math.ceil(phaserRangeOf(cfg).intake / PHASE_STEP_DEG - 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => i * PHASE_STEP_DEG);
}

/** Which cams a VVT option can move. */
export const VVT_OPTS = [
  { id: 'none', label: 'Fixed cams', intake: false, exhaust: false },
  { id: 'intake', label: 'Inlet cam phaser', intake: true, exhaust: false },
  { id: 'dual', label: 'Inlet + exhaust phasers', intake: true, exhaust: true },
];

/**
 * Where the ECU wants the cams, clamped to what the hardware has.
 *
 * @param {object} input
 * @param {{intakeTarget: import('./ecuTables.js').Map2D, exhaustTarget: import('./ecuTables.js').Map2D}} input.cal
 * @param {string} [input.vvt] VVT hardware id
 * @param {number} input.rpm
 * @param {number} input.mapKpa manifold pressure as the ECU reads it
 * @param {object} [input.cfg] engine config, for its phasers' range ({@link phaserRangeOf})
 * @returns {{intakeAdvDeg: number, exhaustRetDeg: number}}
 */
export function camTargets({ cal, vvt, rpm, mapKpa, cfg }) {
  const hw = VVT_OPTS.find((o) => o.id === vvt) ?? VVT_OPTS[0];
  const range = phaserRangeOf(cfg);
  return {
    intakeAdvDeg: hw.intake ? clamp(read2(cal.intakeTarget, rpm, mapKpa), 0, range.intake) : 0,
    exhaustRetDeg: hw.exhaust ? clamp(read2(cal.exhaustTarget, rpm, mapKpa), 0, range.exhaust) : 0,
  };
}

/**
 * True cylinder filling at an intake cam phase, from breathing curves solved at the
 * sample phases.
 *
 * @param {(number[][]|((rpm: number, kpa: number) => number))[]} tables the hardware breathing per
 *   {@link phaseSamplesOf} entry: a function of speed and pressure, or a legacy 8 × 6 table
 * @param {number} rpm
 * @param {number} mapKpa
 * @param {number} intakeAdvDeg
 * @param {number|null} [lift] the lift setting, on an engine with variable lift (lift.js)
 * @returns {number} VE, percent
 */
export function veAtPhase(tables, rpm, mapKpa, intakeAdvDeg, lift = null) {
  // Variable intake lift: one reader over phase and lift together (airflow.js `liftVeAt`).
  const L = /** @type {any} */ (tables?.[0]);
  if (L?.liftReader) return L.liftReader.veAt(rpm, mapKpa, intakeAdvDeg || 0, lift ?? L.nominalLift);
  // Each phase's breathing is a function of speed and pressure (`hardwareVeAt`), or a table
  // on the old 8 × 6 grid from a caller written before it could be.
  const at = (t) => (typeof t === 'function' ? t(rpm, mapKpa) : interp2(t, rpm, mapKpa));
  if (!tables || tables.length === 1 || !intakeAdvDeg) return at(tables[0]);
  return betweenPhases(tables, intakeAdvDeg, at);
}

/**
 * A value between the two phase samples either side of a cam position. Only those two are read:
 * each sample's breathing is solved when it is first asked for, and the others do not count.
 * @template T
 * @param {T[]} samples one per {@link phaseSamplesOf} entry
 * @param {number} deg
 * @param {(sample: T) => number} read
 * @returns {number}
 */
function betweenPhases(samples, deg, read) {
  const last = samples.length - 1;
  if (deg <= 0) return read(samples[0]);
  if (deg >= last * PHASE_STEP_DEG) return read(samples[last]);
  const i = Math.floor(deg / PHASE_STEP_DEG);
  const from = i * PHASE_STEP_DEG;
  if (deg === from) return read(samples[i]);
  return interp1([from, from + PHASE_STEP_DEG], [read(samples[i]), read(samples[i + 1])], deg);
}

/**
 * How the day's air temperature moves cylinder filling (coefficients.js `AMBIENT_VE_EXP`).
 * @param {{ambientK?: number}} [env]
 * @returns {number} a multiplier on VE; 1 on the 25 °C day
 */
export const ambientVeScale = (env) => ((env?.ambientK ?? AMBIENT_K) / AMBIENT_K) ** COEFF.AMBIENT_VE_EXP;

/**
 * A manifold pressure as a share of the day's outside air: the pressure on a sea-level day
 * with the same throttle opening. Filling follows the ratio of manifold to exhaust pressure,
 * and at altitude the tailpipe empties into the thinner air too.
 * @param {number} mapKpa
 * @param {number} baroKpa
 * @returns {{mapKpa: number, scale: number}}
 */
export function ambientNormalized(mapKpa, baroKpa) {
  if (!(baroKpa < BARO_KPA)) return { mapKpa, scale: 1 };
  const scale = BARO_KPA / baroKpa;
  return mapKpa <= baroKpa ? { mapKpa: mapKpa * scale, scale } : { mapKpa: BARO_KPA + (mapKpa - baroKpa), scale: 1 };
}

/**
 * {@link veAtPhase} on the day's air: hot, cold or thin.
 * @param {Parameters<typeof veAtPhase>[0]} tables
 * @param {number} rpm
 * @param {number} mapKpa
 * @param {number} intakeAdvDeg
 * @param {{ambientK?: number, baroKpa?: number}} [env]
 * @param {number|null} [lift]
 */
export const veOnTheDay = (tables, rpm, mapKpa, intakeAdvDeg, env, lift = null) => ambientVeScale(env)
  * veAtPhase(tables, rpm, ambientNormalized(mapKpa, env?.baroKpa ?? BARO_KPA).mapKpa, intakeAdvDeg, lift);

/**
 * The gas exchange's valve loss at an intake cam phase, kPa (airflow.js `VeReader`): 0 where
 * the breathing is a bare table, which does not carry it.
 * @param {Parameters<typeof veAtPhase>[0]} tables
 * @param {number} rpm
 * @param {number} mapKpa
 * @param {number} intakeAdvDeg
 * @param {number|null} [lift]
 */
export function valveLossAtPhase(tables, rpm, mapKpa, intakeAdvDeg, lift = null) {
  if (!tables) return 0;
  const L = /** @type {any} */ (tables[0]);
  if (L?.liftReader) return L.liftReader.lossAt(rpm, mapKpa, intakeAdvDeg || 0, lift ?? L.nominalLift);
  const at = (/** @type {any} */ t) => t.valveLossKpa?.(rpm, mapKpa) ?? 0;
  return tables.length === 1 || !intakeAdvDeg ? at(tables[0]) : betweenPhases(tables, intakeAdvDeg, at);
}

/**
 * The burned gas the same gas exchange leaves per unit of fresh charge, with the exhaust at one
 * atmosphere, at the cams' positions; null where the breathing is a bare table, and the cycle
 * falls back on its closed-form estimate.
 * @param {Parameters<typeof veAtPhase>[0]} tables
 * @param {number} rpm
 * @param {number} mapKpa
 * @param {{intakeAdvDeg?: number, exhaustRetDeg?: number, lift?: number|null}} cam
 * @returns {number|null}
 */
export function burnedAtPhase(tables, rpm, mapKpa, { intakeAdvDeg = 0, exhaustRetDeg = 0, lift = null } = {}) {
  const L = /** @type {any} */ (tables?.[0]);
  if (L?.liftReader) return L.liftReader.burnedAt(rpm, mapKpa, intakeAdvDeg, lift ?? L.nominalLift, exhaustRetDeg);
  if (!L?.burnedAt) return null;
  const at = (/** @type {any} */ t) => t.burnedAt(rpm, mapKpa, exhaustRetDeg);
  return tables.length === 1 || !intakeAdvDeg ? at(L) : betweenPhases(tables, intakeAdvDeg, at);
}

/**
 * {@link burnedAtPhase} on the day's air, read at the pressure ratio the VE is read at. Per
 * standard atmosphere of exhaust still, so a thin day's lower backpressure is scaled back up.
 * @param {Parameters<typeof veAtPhase>[0]} tables
 * @param {number} rpm
 * @param {number} mapKpa
 * @param {{intakeAdvDeg?: number, exhaustRetDeg?: number, lift?: number|null}} cam
 * @param {{baroKpa?: number}} [env]
 * @returns {number|null}
 */
export function burnedOnTheDay(tables, rpm, mapKpa, cam, env) {
  const kpa = ambientNormalized(mapKpa, env?.baroKpa ?? BARO_KPA).mapKpa;
  const burned = burnedAtPhase(tables, rpm, kpa, cam);
  return burned == null ? null : burned * (kpa / mapKpa);
}
