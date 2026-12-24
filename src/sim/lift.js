/**
 * Variable intake valve lift: what lift and duration an engine's intake valves can be given,
 * beyond the phasers that only move a fixed lobe about (ecu/vvt.js).
 *
 * An engine carries it as `engineConfig.lift`, one of two kinds:
 *
 * - `{ type: 'continuous', unit, min, max, step, limits, law }`: lift and duration move together
 *   along one curve, as Nissan's VVEL moves them. The setting `x` is the event's quarter length
 *   in cam degrees, valve opening to full lift (the unit EcuTek's Nissan tables use), so the
 *   quoted duration is 4x crank degrees; `law` is [x, lift in mm] points.
 * - `{ type: 'steps', steps: [{ durationDeg, liftMm, iclDeg? }] }`: separate lobes the
 *   follower switches between. The setting is the step's index; `durationDeg` is at 0.050 inch.
 *
 * Nothing here adds air or torque: a setting is a set of valve events, and the gas exchange
 * (breathing.js) and the closed cycle (cycle.js) work out what they do.
 */

import { COEFF } from './coefficients.js';
import { DURATION_CHECK_LIFT_M } from './breathing.js';
import { clamp, interp1 } from './math.js';

/**
 * @typedef {object} LiftConfig
 * @property {'continuous'|'steps'} type
 * @property {number} [min] smallest setting the mechanism reaches (continuous)
 * @property {number} [max] largest setting
 * @property {number} [step] spacing the breathing is solved at
 * @property {[number, number][]} [law] [setting, valve lift mm]
 * @property {number} [nominal] the setting the engine's own cam figures describe: the factory's largest
 * @property {number} [maxOpenBtdc] earliest the intake valve may open, degrees before TDC, without
 *   meeting the piston
 * @property {string} [maps] whose factory tables it runs ('vvel')
 * @property {{durationDeg: number, liftMm: number, iclDeg?: number}[]} [steps]
 */

/** The settings an engine's lift mechanism spans.
 * @param {LiftConfig} lift */
export const liftRangeOf = (lift) => (lift.type === 'steps' ? { min: 0, max: lift.steps.length - 1 } : { min: lift.min, max: lift.max });

/** The settings the breathing is solved at; between them it is read linearly.
 * @param {LiftConfig} lift
 * @returns {number[]} */
export function liftSamplesOf(lift) {
  if (lift.type === 'steps') return lift.steps.map((_, i) => i);
  const n = Math.ceil((lift.max - lift.min) / lift.step - 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.min(lift.max, lift.min + i * lift.step));
}

/**
 * The lobe the intake valves follow at a setting.
 *
 * The duration a maker quotes is where the lobe leaves its base circle; the model works from
 * the duration at a checking height. On the model's own lobe shape (COEFF.BREATH_LIFT_SHAPE_EXP)
 * the quoted 248 degrees at 10.54 mm of the VQ35HR gives 214 at 0.050 inch, which is what its
 * cam card says, so the same shape converts the variable lobe. A lobe too low to pass 0.050 inch
 * is checked at a third of its own lift.
 *
 * @param {{lift?: LiftConfig, iclDeg?: number}} cfg engine config
 * @param {number} x the setting
 * @returns {{x: number, liftMm: number, quotedDeg: number|null, durationDeg: number, checkLiftM: number, iclDeg: number|null}}
 */
export function liftStateAt(cfg, x) {
  const lift = cfg.lift;
  const { min, max } = liftRangeOf(lift);
  const at = clamp(x, min, max);
  if (lift.type === 'steps') {
    const s = lift.steps[Math.round(at)];
    return { x: Math.round(at), liftMm: s.liftMm, quotedDeg: null, durationDeg: s.durationDeg, checkLiftM: DURATION_CHECK_LIFT_M, iclDeg: s.iclDeg ?? cfg.iclDeg ?? null };
  }
  const liftMm = interp1(lift.law.map((p) => p[0]), lift.law.map((p) => p[1]), at);
  const quotedDeg = 4 * at;
  const checkLiftM = Math.min(DURATION_CHECK_LIFT_M, liftMm / 3000);
  const below = Math.asin(((checkLiftM * 1000) / liftMm) ** (1 / COEFF.BREATH_LIFT_SHAPE_EXP)) / Math.PI;
  return { x: at, liftMm, quotedDeg, durationDeg: quotedDeg * (1 - 2 * below), checkLiftM, iclDeg: cfg.iclDeg ?? null };
}

/**
 * The cam positions the closed cycle is solved at (cycle.js `cycleInputsFor`): phaser angles,
 * and on an engine with variable lift the setting's own intake closing and overlap with the
 * phaser parked. Overlap is on the scale `deriveEngine` uses, signed, so a short lobe that opens
 * well after the exhaust has shut has to be advanced that far before it overlaps at all.
 *
 * @param {object} cfg engine config
 * @param {{intakeAdvDeg: number, exhaustRetDeg: number}} cam
 * @param {number} [x] the lift setting
 * @returns {{intakeAdvDeg: number, exhaustRetDeg: number, lift?: number, ivcAbdcDeg?: number, overlapDeg?: number}}
 */
export function camStateOf(cfg, cam, x) {
  if (!cfg?.lift || x == null) return cam;
  const s = liftStateAt(cfg, x);
  const exDur = cfg.exhaustCamDuration ?? cfg.camDuration;
  const icl = s.iclDeg ?? 118;
  return {
    ...cam, lift: x,
    ivcAbdcDeg: icl + s.durationDeg / 2 - 180,
    overlapDeg: ((s.durationDeg + exDur) / 2 - 210) * COEFF.CAM_OVERLAP_PER_DEG + 2 * (120 - (cfg.lsaDeg ?? 120)),
  };
}
