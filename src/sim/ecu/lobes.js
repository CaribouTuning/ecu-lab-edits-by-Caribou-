/**
 * Two-step cam lobes: which set of lobes the ECU has the valves on, and what it corrects for it.
 *
 * Porsche's VarioCam Plus switches the intake valves between a small lobe and the full one; Audi's
 * valvelift system on the 2.5 TFSI slides the exhaust cam between a short lobe and a long one. The
 * lobes are the engine's hardware (lift.js `steps`); this is the ECU's side: it picks a set by
 * speed and manifold pressure, with room between the two so a steady cruise does not switch back
 * and forth, and it carries the airflow and spark corrections for the small set, because the VE
 * and spark tables on TUNE are written for the full one. Every full-throttle pull runs the full
 * lobes, so a pull and those tables always describe the same engine.
 *
 * The change itself takes one turn of the cam on the real parts, less than one step of LIVE.
 */
import { lobeFor } from '../lift.js';
import { read1, read2 } from './ecuTables.js';

/** Whether this engine has two sets of lobes and an ECU calibrated to use them. */
export const hasLobes = (cfg, vvtCal) => cfg?.lift?.type === 'steps' && !!vvtCal?.lobes;

/** The lobes the ECU asks for: 0 the small set, 1 the full.
 * @param {{vvtCal: any, rpm: number, mapKpa: number, now: number}} at */
export function lobeTarget({ vvtCal, rpm, mapKpa, now }) {
  const c = vvtCal.lobes;
  return lobeFor({ switchKpa: read1(c.switchKpa, rpm), hystKpa: c.hystKpa, lowVePct: read2(c.lowVe, rpm, mapKpa), mapKpa, now });
}

/** Cam positions on a set of lobes. The short exhaust lobe runs with its phaser parked: held where
 * the long lobe wants it, it would open after bottom dead centre.
 * @template {{intakeAdvDeg: number, exhaustRetDeg: number}} C
 * @param {any} cfg @param {C} cam @param {number} lobe
 * @returns {C & {lift: number}} */
export const onLobe = (cfg, cam, lobe) => ({
  ...cam, lift: lobe, ...(lobe === 0 && cfg.lift.steps[0].exhaustDurationDeg ? { exhaustRetDeg: 0 } : {}),
});

/** What the ECU adds to its VE and spark tables while the small lobes are in.
 * @param {any} cfg @param {any} vvtCal @param {number|null|undefined} lobe @param {number} rpm @param {number} mapKpa */
export function lobeCorrection(cfg, vvtCal, lobe, rpm, mapKpa) {
  if (lobe !== 0 || !hasLobes(cfg, vvtCal)) return { vePct: 0, sparkDeg: 0 };
  return { vePct: read2(vvtCal.lobes.lowVe, rpm, mapKpa), sparkDeg: read2(vvtCal.lobes.lowSpark, rpm, mapKpa) };
}
