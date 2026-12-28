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
 *   The last step is the lobe the engine's own cam figures describe. A step may bring its own
 *   exhaust lobe too (`exhaustDurationDeg`, `exhaustCentreDeg` before TDC), as Audi's valvelift
 *   system does, and the exhaust phaser position it runs at (`exhaustHoldDeg`).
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
 * @property {LiftStep[]} [steps]
 * @property {{rpm: number[], kpa: number[], hystKpa: number}} [factorySwitch] where the maker's ECU
 *   changes from the small lobes to the full ones, where that is published
 */

/**
 * @typedef {{durationDeg: number, liftMm: number, iclDeg?: number, exhaustDurationDeg?: number,
 *   exhaustCentreDeg?: number, exhaustHoldDeg?: number, label?: string}} LiftStep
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
 * @param {any} cfg engine config
 * @param {number} x the setting
 * @returns {{x: number, liftMm: number, quotedDeg: number|null, durationDeg: number, checkLiftM: number, iclDeg: number|null,
 *   exhaustDurationDeg?: number, exhaustCentreDeg?: number, exhaustHoldDeg?: number}}
 */
export function liftStateAt(cfg, x) {
  const lift = cfg.lift;
  const { min, max } = liftRangeOf(lift);
  const at = clamp(x, min, max);
  if (lift.type === 'steps') {
    const i = Math.round(at);
    const step = lift.steps[i];
    // The full lobe is the cam card's, so another cam or a cam degreed on BUILD is the one it opens
    // the valves with. The smaller lobes are the factory's own parts and stay as they are.
    const icl = cfg.iclDeg ?? step.iclDeg;
    const s = i < lift.steps.length - 1 ? step : {
      ...step, durationDeg: cfg.camDuration ?? step.durationDeg, liftMm: cfg.intakeLiftMm ?? step.liftMm, iclDeg: icl,
      ...(step.exhaustDurationDeg ? {
        exhaustDurationDeg: cfg.exhaustCamDuration ?? step.exhaustDurationDeg,
        exhaustCentreDeg: cfg.lsaDeg != null && icl != null ? 2 * cfg.lsaDeg - icl : step.exhaustCentreDeg,
      } : {}),
    };
    return { x: i, liftMm: s.liftMm, quotedDeg: null, durationDeg: s.durationDeg, checkLiftM: DURATION_CHECK_LIFT_M, iclDeg: s.iclDeg ?? cfg.iclDeg ?? null,
      ...(s.exhaustDurationDeg ? { exhaustDurationDeg: s.exhaustDurationDeg, exhaustCentreDeg: s.exhaustCentreDeg } : {}),
      ...(s.exhaustHoldDeg != null ? { exhaustHoldDeg: s.exhaustHoldDeg } : {}) };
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
 * @returns {{intakeAdvDeg: number, exhaustRetDeg: number, lift?: number, ivcAbdcDeg?: number, overlapDeg?: number, evoAtdcDeg?: number}}
 */
export function camStateOf(cfg, cam, x) {
  if (!cfg?.lift || x == null) return cam;
  const s = liftStateAt(cfg, x);
  if (cfg.lift.type === 'steps') {
    // The full lobe is the cam card's own, which the derived engine already carries.
    if (s.x === cfg.lift.steps.length - 1) return { ...cam, lift: x };
    const centre = s.exhaustCentreDeg ?? 2 * cfg.lsaDeg - cfg.iclDeg;
    const dur = s.exhaustDurationDeg ?? cfg.exhaustCamDuration ?? cfg.camDuration;
    return {
      ...cam, lift: x, ivcAbdcDeg: s.iclDeg + s.durationDeg / 2 - 180,
      overlapDeg: ((s.durationDeg + dur) / 2 - 210) * COEFF.CAM_OVERLAP_PER_DEG + 2 * (120 - (s.iclDeg + centre) / 2),
      evoAtdcDeg: 360 - centre - dur / 2,
    };
  }
  const exDur = cfg.exhaustCamDuration ?? cfg.camDuration;
  const icl = s.iclDeg ?? 118;
  return {
    ...cam, lift: x,
    ivcAbdcDeg: icl + s.durationDeg / 2 - 180,
    overlapDeg: ((s.durationDeg + exDur) / 2 - 210) * COEFF.CAM_OVERLAP_PER_DEG + 2 * (120 - (cfg.lsaDeg ?? 120)),
  };
}

/**
 * Which lobe a two-step engine should be on. The ECU switches at a manifold pressure, and the two
 * lobes need different pressures for the same air, so going down it asks what the small lobe WOULD
 * run at (its share of the full lobe's filling, `lowVe`) and leaves `hystKpa` of room. That keeps
 * a steady cruise from switching back and forth.
 * @param {{switchKpa: number, hystKpa: number, lowVePct: number, mapKpa: number, now: number}} at
 * @returns {0|1}
 */
export function lobeFor({ switchKpa, hystKpa, lowVePct, mapKpa, now }) {
  if (now === 0) return mapKpa > switchKpa ? 1 : 0;
  return mapKpa / Math.max(0.2, 1 + lowVePct / 100) < switchKpa - hystKpa ? 0 : 1;
}
