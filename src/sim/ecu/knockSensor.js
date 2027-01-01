/**
 * The knock sensor: an accelerometer bolted to the block, which hears detonation AND
 * everything else the engine does mechanically.
 *
 * Detonation rings the cylinder at its acoustic resonance, and the ring's amplitude
 * grows with how hard the end gas went off — here, with how far past the knock limit the
 * spark is, scaled by cylinder pressure. The valvetrain makes noise in the same band,
 * growing with the square of engine speed and with how hard the valves are slammed
 * shut: stiffer springs and bigger cams are louder.
 *
 * The ECU compares the band-passed signal against a threshold per RPM. Set it too low
 * and valve noise at high RPM is "knock" — the ECU retards for nothing and the engine
 * goes flat at the top end. Set it too high and real knock runs unheard. The factory sets
 * it just above the noise of the engine as built, which is why changing the cam or the
 * springs without re-learning the threshold produces false knock.
 */

import { clamp } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { read1 } from './ecuTables.js';

/**
 * Background mechanical noise in the knock band, volts.
 * @param {number} rpm
 * @param {{springRate?: number, camDuration?: number}} derived
 * @returns {number}
 */
export function knockNoiseV(rpm, derived) {
  const valvetrain = Math.sqrt((derived.springRate ?? E.KNOCK_NOISE_REF_SPRING) / E.KNOCK_NOISE_REF_SPRING)
    * (1 + Math.max(0, (derived.camDuration ?? E.KNOCK_NOISE_REF_CAM_DEG) - E.KNOCK_NOISE_REF_CAM_DEG) / E.KNOCK_NOISE_CAM_SPAN_DEG);
  return E.KNOCK_NOISE_FLOOR_V + E.KNOCK_NOISE_V * Math.pow(Math.max(0, rpm) / E.KNOCK_NOISE_REF_RPM, 2) * valvetrain;
}

/**
 * Knock signal per degree past the knock limit, volts. Pressure scales the ring.
 * @param {number} peakBar cylinder pressure the knock happens at
 * @returns {number}
 */
export function knockSignalPerDegV(peakBar) {
  return E.KNOCK_SIGNAL_V_PER_BAR * Math.max(E.KNOCK_SIGNAL_MIN_BAR, peakBar);
}

/**
 * The factory threshold: just above the peaks of this engine's own noise.
 * @param {number} rpm
 * @param {{springRate?: number, camDuration?: number}} derived
 * @returns {number} volts
 */
export function factoryKnockThresholdV(rpm, derived) {
  return E.KNOCK_FACTORY_MARGIN * knockNoiseV(rpm, derived) + E.KNOCK_FACTORY_OFFSET_V;
}

/** Share of a ring heard by a window from `from` to `to`, degrees after TDC. The ring starts as
 *  the end gas goes off and dies away in time, so in degrees it lasts longer at speed. */
const ringShare = (from, to, rpm) => {
  const span = (E.KNOCK_RING_MS / 1000) * 6 * Math.max(300, rpm);
  const at = (deg) => Math.exp(-Math.max(0, deg - E.KNOCK_ONSET_ATDC) / span);
  return Math.max(0, at(from) - at(to));
};

/**
 * What the ECU's own settings do to the noise and to the ring: the crank-angle window it listens
 * in, and the gain it gives a cylinder. Both 1 on the factory's window and gains. A gain raises
 * the two together, so it cannot make knock stand out from noise; a window can.
 *
 * @param {any} ig the calibration's ignition section
 * @param {number} rpm
 * @param {number|null} [cyl] the cylinder listened to, or none for the engine as one: the
 *   average gain, since each cylinder answers for its own
 * @returns {{noise: number, ring: number}}
 */
export function knockEar(ig, rpm, cyl = null) {
  const [from0, to0] = [E.KNOCK_WINDOW_FROM_ATDC, E.KNOCK_WINDOW_FROM_ATDC + E.KNOCK_WINDOW_LENGTH_DEG];
  const from = ig.knockWindowFrom ?? from0;
  const length = ig.knockWindowLength ?? E.KNOCK_WINDOW_LENGTH_DEG;
  const gains = ig.knockGain ?? [];
  const pct = cyl != null ? gains[cyl] ?? 0 : gains.length ? gains.reduce((s, v) => s + v, 0) / gains.length : 0;
  const gain = 1 + pct / 100;
  if (from === from0 && from + length === to0) return { noise: gain, ring: gain };
  return {
    noise: gain * Math.pow(Math.max(1, length) / E.KNOCK_WINDOW_LENGTH_DEG, E.KNOCK_WINDOW_NOISE_EXP),
    ring: gain * (ringShare(from, from + length, rpm) / ringShare(from0, to0, rpm)),
  };
}

/**
 * What a steady knock controller can and cannot do at one point.
 *
 * @param {object} input
 * @param {number} input.rpm
 * @param {number} input.peakBar estimated peak cylinder pressure
 * @param {number} input.thresholdV the ECU's threshold here
 * @param {{springRate?: number, camDuration?: number}} input.derived
 * @param {number} input.maxRetardDeg
 * @param {number} [input.noiseGain] what the ECU's window and gain do to the noise (knockEar)
 * @param {number} [input.ringGain] and to a ring
 * @returns {{deadbandDeg: number, falseRetardDeg: number, noiseV: number, perDegV: number}}
 *   `deadbandDeg`: how far past the limit knock can go before it is heard.
 *   `falseRetardDeg`: retard the controller settles at from noise alone.
 */
export function knockDetection({ rpm, peakBar, thresholdV, derived, maxRetardDeg, noiseGain = 1, ringGain = 1 }) {
  const noise = knockNoiseV(rpm, derived) * noiseGain;
  const perDeg = Math.max(1e-6, knockSignalPerDegV(peakBar) * ringGain);
  const deadbandDeg = Math.max(0, thresholdV - noise) / perDeg;
  // Fraction of the time noise peaks cross the threshold. Each crossing is a retard step
  // and recovery is slow, so even a modest crossing rate pins the retard near its limit.
  const cross = clamp((E.KNOCK_NOISE_PEAK * noise - thresholdV) / (E.KNOCK_NOISE_SPREAD * noise), 0, 1);
  return { deadbandDeg, falseRetardDeg: maxRetardDeg * Math.sqrt(cross), noiseV: noise, perDegV: perDeg };
}

/**
 * The knock threshold the ECU applies at an engine speed.
 *
 * Inside the table's RPM range it is the table. Past its last breakpoint a real ECU
 * holds the last value — but the valvetrain keeps getting louder with speed, so a flat
 * threshold there calls the engine's own noise knock and pulls timing from an engine
 * that is not knocking. That is an artefact of where the axis happens to stop, not a
 * calibration decision, so past the end the table's margin over the noise is carried on
 * along this engine's own noise curve.
 *
 * @param {{x: number[], z: number[]}} table the calibrated threshold by RPM
 * @param {number} rpm
 * @param {{springRate?: number, camDuration?: number}} derived
 * @returns {number} volts
 */
export function knockThresholdAt(table, rpm, derived) {
  const last = table.x[table.x.length - 1];
  const v = read1(table, rpm);
  if (rpm <= last) return v;
  return v * (knockNoiseV(rpm, derived) / knockNoiseV(last, derived));
}
