/**
 * How late the wideband is, and the closed loop that has to live with it.
 *
 * A change of fuel is not read when it is injected. It rides through the cylinder (injection to
 * exhaust, a fixed number of crank degrees, so long at idle), then down the exhaust to the sensor
 * (the pipe's volume over the volume of gas flowing through it, so long at idle again and next to
 * nothing at full load), and then the sensor itself takes time to answer.
 *
 * The first two are a pure delay. The gas is kept as a queue: every sample moves toward the
 * sensor by dt / delay each step and is read when it has gone the whole way, interpolated between
 * samples. That holds for a delay that changes while the gas is on its way (a throttle opened at
 * idle sweeps the pipe clean) and for any step length.
 *
 * A correction made harder than the delay allows is made again before its result is seen: the trim
 * overshoots, reverses, and the mixture swings for ever. That is why the gains are what they are.
 */

import { R_AIR } from '../constants.js';
import { clamp } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';

/**
 * Exhaust volume between the ports and the sensor, litres.
 * @param {{displacementL: number, mods?: any, turboOn?: boolean}} hw
 */
export function o2PipeVolumeL({ displacementL, mods, turboOn }) {
  return displacementL * (mods?.headers ? E.O2_VOLUME_PER_L_HEADERS : E.O2_VOLUME_PER_L) + (turboOn ? E.O2_VOLUME_TURBO_L : 0);
}

/**
 * The pure delay from injection to the sensor, seconds.
 * @param {{rpm: number, exhaustGps: number, exhaustK: number, volumeL: number}} at
 * @returns {{cycleS: number, pipeS: number, delayS: number}}
 */
export function o2Delay({ rpm, exhaustGps, exhaustK, volumeL }) {
  const cycleS = E.O2_CYCLE_DEG / (6 * Math.max(100, rpm));
  const litresPerS = (exhaustGps * R_AIR * exhaustK) / E.O2_EXHAUST_PA;
  const pipeS = volumeL / Math.max(0.1, litresPerS);
  return { cycleS, pipeS, delayS: Math.min(E.O2_DELAY_MAX_S, cycleS + pipeS) };
}

/**
 * One step of the gas on its way to the sensor.
 * @param {{p: number, q: {p: number, t: number, lambda: number, target: number}[]}|null|undefined} pipe
 * @param {{t: number, lambda: number, target: number}} sample what is made now
 * @param {number} dt @param {number} delayS
 * @returns {{pipe: {p: number, q: any[]}, lambda: number, target: number, ageS: number}} what the
 *   sensor's tip is in, the target it was made for, and how long ago it was made
 */
export function stepPipe(pipe, sample, dt, delayS) {
  const p = (pipe?.p ?? 0) + dt / Math.max(1e-4, delayS);
  const q = [...(pipe?.q ?? []), { p, ...sample }];
  const at = p - 1;
  let i = 0;
  while (i < q.length - 1 && q[i + 1].p <= at) i += 1;
  const a = q[i];
  const b = q[i + 1] ?? a;
  const f = b === a ? 0 : clamp((at - a.p) / Math.max(1e-12, b.p - a.p), 0, 1);
  const mix = (k) => a[k] + (b[k] - a[k]) * f;
  return { pipe: { p, q: q.slice(i) }, lambda: mix('lambda'), target: mix('target'), ageS: sample.t - mix('t') };
}

/**
 * The short-term trim: proportional plus integral on how far the reading is off the target.
 * @param {number} integral the integral part so far, percent
 * @param {{errPct: number, dt: number, fuel: any}} at
 * @returns {{integral: number, stft: number}}
 */
export function stepShortTrim(integral, { errPct, dt, fuel }) {
  const next = clamp(integral + integralPerS(fuel.stftGain) * errPct * dt, -fuel.stftLimit, fuel.stftLimit);
  return { integral: next, stft: clamp(next + (fuel.stftP ?? 0) * errPct, -fuel.stftLimit, fuel.stftLimit) };
}

/** The integral setting as percent of trim per second for each percent of error. */
export const integralPerS = (gain) => gain * E.STFT_GAIN_TO_PER_S;

/**
 * The integral gain that leaves a loop this late half its margin: an integral loop swings for ever
 * once gain × lag reaches π/2, and this stops at π/4.
 * @param {number} lagS the delay plus the sensor's and the filter's own lags
 * @returns {number} in the setting's own units, a whole number
 */
export const safeStftGain = (lagS) => Math.max(1, Math.floor((Math.PI / 4 / Math.max(0.05, lagS)) / E.STFT_GAIN_TO_PER_S));

/**
 * Trims that swing for ever instead of settling, off the live log: closed loop, a steady engine,
 * and the short-term trim turning round again and again.
 * @param {object[]} [log] newest last
 * @param {any} [fuel] the calibration's fuel section
 * @returns {{swingPct: number, periodS: number, delayS: number, lagS: number, gain: number, safeGain: number,
 *   safeP: number|null, text: string}|null}
 */
export function trimHunt(log = [], fuel = null) {
  const end = log.at(-1)?.t;
  const rows = log.filter((r) => r.t > end - E.TRIM_HUNT_WINDOW_S);
  if (!fuel || rows.length < 20 || end - rows[0].t < E.TRIM_HUNT_WINDOW_S * 0.8) return null;
  if (rows.some((r) => !r.closedLoop || (r.cut ?? 0) > 0)) return null;
  const pedals = rows.map((r) => r.pedal);
  if (Math.max(...pedals) - Math.min(...pedals) > 2) return null;
  // Turning points further apart than the noise. A trim walking to a new place turns once.
  const turns = [];
  let hi = rows[0]; let lo = rows[0]; let dir = 0;
  for (const r of rows) {
    if (r.stft > hi.stft) hi = r;
    if (r.stft < lo.stft) lo = r;
    if (dir >= 0 && hi.stft - r.stft > E.TRIM_HUNT_SWING_PCT) { turns.push(hi); dir = -1; lo = r; }
    else if (dir <= 0 && r.stft - lo.stft > E.TRIM_HUNT_SWING_PCT) { turns.push(lo); dir = 1; hi = r; }
  }
  if (turns.length < 4) return null;
  const last = turns.slice(-4);
  const swingPct = Math.max(...last.map((r) => r.stft)) - Math.min(...last.map((r) => r.stft));
  const periodS = ((last[3].t - last[0].t) / 3) * 2;
  const mean = (k) => rows.reduce((s, r) => s + (r[k] ?? 0), 0) / rows.length;
  const delayS = mean('o2DelayS');
  const lagS = delayS + mean('o2LagS');
  const safeGain = Math.min(fuel.stftGain, safeStftGain(lagS));
  const safeP = (fuel.stftP ?? 0) > E.STFT_P_SAFE ? E.STFT_P_STOCK : null;
  const gainIsHigh = safeGain < fuel.stftGain;
  if (!gainIsHigh && safeP == null) return null;
  const fixes = [
    gainIsHigh && `lower Short-term trim gain from ${fuel.stftGain} to about ${safeGain}`,
    safeP != null && `lower Short-term trim proportional from ${fuel.stftP} to ${safeP}`,
  ].filter(Boolean).join(' and ');
  return {
    swingPct, periodS, delayS, lagS, gain: fuel.stftGain, safeGain, safeP,
    text: `The fuel trims are hunting: a ${swingPct.toFixed(0)}% swing every ${periodS.toFixed(1)} s. The gas takes ${delayS.toFixed(2)} s to reach the O2 sensor here, and the sensor and its filter add ${(lagS - delayS).toFixed(2)} s, so the ECU keeps correcting an error it has already fixed. The gain is too high for that delay, and the delay cannot be tuned out: on TUNE → FUEL, ${fixes}.`,
  };
}
