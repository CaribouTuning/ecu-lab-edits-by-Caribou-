/**
 * Knock on the live engine, cylinder by cylinder.
 *
 * Cylinders do not knock together. The runners feed some more air than others and the middle of a
 * bank runs hotter (`cylinderDistribution`), so one cylinder reaches its limit first. The ECU
 * listens in a window of crank angle after each cylinder fires, which is how one sensor can tell
 * them apart, and with per-cylinder control it retards only the one it heard.
 *
 * What it costs: solving every cylinder's knock limit each step would multiply LIVE's work by the
 * cylinder count. The spread is small (a few percent of air, a few kelvin), so the limit moves in
 * proportion to it: two extra solves, one with more air and one with a hotter chamber, give the
 * slope for all of them. They run only near the knock limit, and again only when the engine has
 * moved to a different point.
 *
 * One story with the dyno: with cylinder modelling off (its default) the dyno's single cylinder
 * stands for the one that knocks first, so here that cylinder has the dyno's limit and the rest
 * have more room. With it on, each cylinder sits where the dyno solves it.
 */

import { ECU_COEFF as E } from './ecuCoefficients.js';
import { knockDetection, knockEar } from './knockSensor.js';

/** A fresh knock state for `n` cylinders. */
export const makeLiveKnock = (n) => ({ retard: Array(n).fill(0), quiet: Array(n).fill(99), volts: Array(n).fill(0), room: Array(n).fill(0), slope: null });

/**
 * How well the sensor hears each cylinder's ring against the engine's own noise, about 1 on
 * average. One sensor sits midway along the bank, so the end cylinders are the quietest.
 * @param {{x: number}[]} dist
 * @returns {number[]}
 */
export function sensorCoupling(dist) {
  const raw = dist.map((d) => 1 / (1 + E.KNOCK_DISTANCE_LOSS * Math.abs(d.x)));
  const mean = raw.reduce((s, v) => s + v, 0) / raw.length;
  return raw.map((v) => v / mean);
}

/**
 * How the knock limit moves with a cylinder's air and chamber heat, solved only near the limit.
 * @param {any} slope what is known already
 * @param {{rpm: number, mapKpa: number, limit: number, near: boolean, limitWith: (air: number, chamberK: number) => number}} at
 * @returns {any} degrees of knock limit per unit of air share and per kelvin
 */
function stepSlope(slope, { rpm, mapKpa, limit, near, limitWith }) {
  const moved = !slope || Math.abs(rpm - slope.rpm) > E.KNOCK_SLOPE_RPM || Math.abs(mapKpa - slope.mapKpa) > E.KNOCK_SLOPE_KPA;
  if (!near || (!moved && !slope.half)) return slope;
  const per = (l, by) => (l >= E.KNOCK_LIMIT_UNBOUNDED_DEG ? 0 : Math.min(0, l - limit) / by);
  // One solve a step: the air this time, the heat the next.
  if (moved) return { rpm, mapKpa, air: per(limitWith(1 + E.KNOCK_SLOPE_AIR, 0), E.KNOCK_SLOPE_AIR), heat: slope?.heat ?? E.KNOCK_SLOPE_HEAT_START, half: true };
  return { ...slope, heat: per(limitWith(1, E.KNOCK_SLOPE_HEAT_K), E.KNOCK_SLOPE_HEAT_K), half: false };
}

/**
 * One step of knock and knock control over every cylinder that is firing.
 *
 * @param {ReturnType<typeof makeLiveKnock>} st
 * @param {object} at
 * @param {any} at.cal
 * @param {any[]} at.dist each cylinder's share of the air and heat (strategy.js)
 * @param {number[]} at.shut cylinders not firing, by index
 * @param {number} at.rpm @param {number} at.mapKpa @param {number} at.dt
 * @param {boolean} at.listening whether the controller's own window (speed and load) is open
 * @param {number} at.marginDeg the solved cylinder's knock limit less the spark asked for
 * @param {number} at.limitDeg that knock limit
 * @param {number} at.peakBar @param {number} at.thresholdV
 * @param {any} at.derived
 * @param {(air: number, chamberK: number) => number} at.limitWith
 * @param {() => number} at.random
 * @returns {{state: any, retardMax: number, retardMean: number, unheardMax: number, volts: number, knocking: boolean, heard: boolean}}
 */
export function stepLiveKnock(st, { cal, dist, shut, rpm, mapKpa, dt, listening, marginDeg, limitDeg, peakBar, thresholdV, derived, limitWith, random }) {
  const n = dist.length;
  const ig = cal.ignition;
  const prev = st?.retard?.length === n ? st : makeLiveKnock(n);
  const fires = dist.map((_, i) => !shut.includes(i));
  const near = marginDeg < E.KNOCK_NEAR_DEG && limitDeg < E.KNOCK_LIMIT_UNBOUNDED_DEG;
  const slope = stepSlope(prev.slope, { rpm, mapKpa, limit: limitDeg, near, limitWith });
  const modelled = !!cal.config.cylinderModel;
  // Where each cylinder's knock limit sits against the solved one, and its own spark trim.
  const raw = dist.map((d) => (slope ? slope.air * (d.air - 1) + slope.heat * d.chamberK : 0));
  const first = modelled ? 0 : Math.min(...raw.filter((_, i) => fires[i]));
  const room = raw.map((r, i) => r - first - (modelled ? ig.cylTrim?.[i] ?? 0 : 0));
  const coupling = sensorCoupling(dist);

  const next = { retard: [...prev.retard], quiet: [...prev.quiet], volts: Array(n).fill(0), room, slope };
  let unheardMax = 0; let heardAny = false; let knocking = false;
  for (let i = 0; i < n; i += 1) {
    if (!fires[i]) { next.retard[i] = 0; continue; }
    const over = -(marginDeg + room[i]);
    if (over > 0) knocking = true;
    // Past the limit with what the ECU has already taken out of this cylinder.
    const ringing = Math.max(0, over - (listening ? prev.retard[i] : 0));
    unheardMax = Math.max(unheardMax, ringing);
    const ear = knockEar(ig, rpm, i);
    const det = knockDetection({ rpm, peakBar, thresholdV, derived, maxRetardDeg: ig.knockMaxRetard, noiseGain: ear.noise, ringGain: ear.ring * coupling[i] });
    next.volts[i] = det.noiseV + ringing * det.perDegV;
    // Each cylinder answers for its own noise. Retarding them all together, the engine as one
    // trips as often as one does.
    const noiseTrips = det.falseRetardDeg > 0.5 && random() < det.falseRetardDeg / ig.knockMaxRetard / (ig.knockPerCylinder ? 1 : n);
    const heard = listening && (next.volts[i] > thresholdV || noiseTrips);
    // A noise peak that tripped the threshold is what the log shows, not the noise's mean.
    if (noiseTrips) next.volts[i] = Math.max(next.volts[i], E.KNOCK_NOISE_PEAK * det.noiseV);
    // The logged signal is never the same twice: the nearer cylinders read louder and each event
    // rings the block a little differently. What it may trip is `noiseTrips`' to say, so a reading
    // the ECU did not act on stays under its threshold.
    if (!heard) {
      const wander = (random() + random() - 1) * Math.sqrt(6) * E.KNOCK_NOISE_SCATTER;
      const v = next.volts[i] + det.noiseV * (coupling[i] * (1 + wander) - 1);
      next.volts[i] = next.volts[i] > thresholdV ? v : Math.min(v, 0.98 * thresholdV);
    }
    if (heard) {
      heardAny = true;
      next.retard[i] = Math.min(ig.knockMaxRetard, prev.retard[i] + ig.knockStep);
      next.quiet[i] = 0;
    } else {
      next.quiet[i] = prev.quiet[i] + dt;
      if (next.quiet[i] > ig.knockRecoveryDelayS) next.retard[i] = Math.max(0, prev.retard[i] - ig.knockRecoveryDegS * dt);
    }
  }
  // Without per-cylinder control every cylinder takes what the worst one needs.
  const firing = next.retard.filter((_, i) => fires[i]);
  const retardMax = Math.max(0, ...firing);
  if (!ig.knockPerCylinder) next.retard = next.retard.map((_, i) => (fires[i] ? retardMax : 0));
  return {
    state: next, retardMax,
    retardMean: ig.knockPerCylinder ? firing.reduce((s, v) => s + v, 0) / Math.max(1, firing.length) : retardMax,
    unheardMax, volts: Math.max(...next.volts), knocking, heard: heardAny,
  };
}
