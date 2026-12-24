/**
 * Cylinder deactivation as the ECU runs it: when four cylinders may do the work of eight, and how
 * far the throttle has to open so they do.
 *
 * The physics of a shut cylinder is in ../deactivation.js. This is the strategy: the window it is
 * allowed in, the torque model that decides, and the changeover (`stepDeac`, for LIVE).
 *
 * SOURCES. Audi's own page on the engine (audi-technology-portal.de, "4.0 TFSI engine with cylinder
 * on demand"): cylinders 2, 3, 5 and 8 shut, 960 to 3,500 RPM, third gear or higher, coolant at 30
 * degrees or more, up to 120 to 250 Nm depending on engine speed, a changeover of about 300 ms.
 * ESTIMATED: the shape of the torque line between those figures, the room before changing back and
 * the wait between changes.
 */
import { clamp } from '../math.js';
import { R_AIR } from '../constants.js';
import { deacCylinders, deacFrictionPa, firingEngine } from '../deactivation.js';
import { rubbingFmepPa } from '../friction.js';
import { read1 } from './ecuTables.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';

/** Whether this engine can shut cylinders and its ECU is calibrated to. */
export const hasDeac = (cfg, cal) => deacCylinders(cfg) > 0 && !!cal?.deac;

/**
 * The ECU's torque model: crank torque from the air each firing cylinder takes, less the pumping
 * and the friction. It is a model, as on a real ECU, so what it expects and what the engine makes
 * agree to a few per cent, not exactly.
 * @param {{derived: any, shut: number, rpm: number, mapKpa: number, empKpa: number, ve: number, chargeK: number}} at
 * @returns {number} Nm
 */
export function modelTorqueNm({ derived, shut, rpm, mapKpa, empKpa, ve, chargeK }) {
  const firing = firingEngine(derived, shut);
  const airKgM3 = (ve / 100) * (mapKpa * 1000) / (R_AIR * chargeK);
  const friction = shut > 0 ? deacFrictionPa(rpm, firing, mapKpa) : rubbingFmepPa(rpm, derived.springPa || 0, derived, mapKpa);
  const bmepPa = E.DEAC_WORK_PER_KG_AIR * airKgM3 - (empKpa - mapKpa) * 1000 - friction;
  return (bmepPa * firing.displacementL / 1000) / (4 * Math.PI);
}

/**
 * Whether the ECU may run on fewer cylinders here, apart from torque.
 * @param {{c: any, rpm: number, ectC: number, gear: number, active: boolean}} at
 */
export const deacWindow = ({ c, rpm, ectC, gear, active }) => !!c.enabled
  && rpm >= c.minRpm + (active ? 0 : E.DEAC_RPM_HYST) && rpm <= c.maxRpm - (active ? 0 : E.DEAC_RPM_HYST)
  && ectC >= c.minEctC && gear >= c.minGear;

/**
 * What fewer cylinders would need here: the torque all of them make at the pedal's opening, and the
 * opening at which the ones left make the same. Four cylinders draw half as much through the
 * plate, so much the same opening leaves them at nearly twice the manifold pressure.
 *
 * @param {object} at
 * @param {any} at.c the calibration block (`cal.deac`)
 * @param {any} at.derived the whole engine
 * @param {number} at.shut cylinders to shut
 * @param {number} at.rpm
 * @param {number} at.frac the opening the pedal asks for, 0 to 1
 * @param {boolean} at.active whether they are shut now (the room before changing back)
 * @param {(frac: number, shut: number) => {mapKpa: number, empKpa: number, ve: number, chargeK: number}} at.airAt
 *   the manifold the ECU expects at an opening with that many shut
 * @returns {{wantNm: number, ok: boolean, frac: number, short?: boolean}} `ok` when they may run
 *   it; `short` when the torque is inside the window but they cannot make it
 */
export function deacThrottle({ c, derived, shut, rpm, frac, active, airAt }) {
  const wantNm = modelTorqueNm({ derived, shut: 0, rpm, ...airAt(frac, 0) });
  const limit = read1(c.maxNm, rpm);
  if (!(wantNm > 0) || wantNm > (active ? limit : limit - c.hystNm)) return { wantNm, ok: false, frac };
  const madeAt = (f) => modelTorqueNm({ derived, shut, rpm, ...airAt(f, shut) });
  if (madeAt(1) < wantNm) return { wantNm, ok: false, frac, short: true };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i += 1) {
    const mid = (lo + hi) / 2;
    if (madeAt(mid) < wantNm) lo = mid; else hi = mid;
  }
  return { wantNm, ok: true, frac: hi };
}

/**
 * One step of LIVE's changeover. The blade goes to the new manifold pressure first; the cylinders
 * then shut, or come back, one after the other in firing order; spark retard hides the torque the
 * manifold has too much of on the way. About 300 ms end to end, Audi's figure.
 *
 * @param {object} at
 * @param {any} at.c @param {any} at.derived @param {number} at.shut the most it can shut
 * @param {any} at.st the last step's state, or null @param {number} at.dt
 * @param {number} at.rpm @param {number} at.frac the pedal's opening
 * @param {boolean} at.allowed the window and everything else that must be quiet
 * @param {boolean} at.stuck the lobe actuators do not answer
 * @param {any} at.airAt as in `deacThrottle`
 * @param {number} at.key changes when the plan has to be worked out again for another reason
 * @returns {any} `{on, x, since, shut, blade, wantNm, tried, plan}`
 */
export function stepDeac({ c, derived, shut, st, dt, rpm, frac, allowed, stuck, airAt, key }) {
  const s = st ?? { on: false, x: 0, since: 0, shut: 0, plan: null, tried: false };
  let { plan } = s;
  if (!allowed && s.x === 0) return { ...s, on: false, since: 0, shut: 0, blade: frac, plan: null, tried: stuck && s.tried };
  if (!plan || plan.on !== s.on || Math.abs(plan.rpm - rpm) > 20 || Math.abs(plan.at - frac) > 0.002 || plan.key !== key) {
    plan = { ...deacThrottle({ c, derived, shut, rpm, frac, active: s.on, airAt }), rpm, at: frac, key, on: s.on };
  }
  const want = allowed && plan.ok && (s.on || s.since >= c.holdS);
  // The actuators do not answer: the ECU sees the cylinders still firing, sets its code and keeps
  // every one of them on.
  if (stuck) return { ...s, on: false, x: 0, shut: 0, since: s.since + dt, blade: frac, plan, tried: s.tried || want };
  const x = clamp(s.x + (want ? dt : -dt) / E.DEAC_CHANGE_S, 0, 1);
  const n = Math.round(shut * clamp((x - 0.5) * 2, 0, 1));
  // The plate is sized for the cylinders drawing through it now, so the pressure gets there
  // before the last of them has changed.
  const [goal, drawFor] = want ? [plan.frac, derived.cyl - shut] : [frac, derived.cyl];
  const blade = clamp(goal * Math.sqrt((derived.cyl - n) / drawFor), 0, 1);
  return { on: want, x, since: want === s.on ? s.since + dt : 0, shut: n, blade, wantNm: plan.wantNm, plan, tried: false };
}

/**
 * Spark retard that hides the extra torque while the manifold is still at the other mode's
 * pressure: the ECU's curve of torque against retard from best, run backwards.
 * @param {number} share torque wanted over torque the engine would make, 0 to 1
 */
export const deacRetardDeg = (share) => Math.min(E.DEAC_RETARD_MAX_DEG, Math.sqrt(Math.max(0, 1 - clamp(share, 0, 1)) / E.DEAC_RETARD_LOSS_PER_DEG2));

