/**
 * Correcting the air meter's curve from logs, the way a MAF car is tuned: sort what the wideband
 * says was missing by the signal the meter gave at that moment, and move each point of the curve
 * by its own share. The counterpart of Correct VE from logs, which sorts by speed and pressure.
 *
 * On the mixed strategy a miss is part VE table and part meter, and only the meter's part
 * (`trimPct`, `mafPct`) belongs here, exactly as Correct VE leaves that part out; so the two can be
 * used one after the other without chasing each other. On MAF alone there is no VE table and the
 * whole miss is the meter's.
 */

import { read1 } from './ecuTables.js';

/** A correction past this in one step is a bad log, not a bad curve. */
const RATIO_MIN = 0.6;
const RATIO_MAX = 1.6;
/** Air counted twice past this is left out, percent: the same signal means other air at other speeds. */
const REVERSION_SKIP_PCT = 2;
/** Protections that change the fuel on purpose. */
const FUELLING = ['egt', 'lean', 'fuelpressure', 'nitrous lean', 'limp'];

/**
 * The part of the meter curve a log shows, and what it asks for.
 *
 * @param {any[]} points pull points
 * @param {any[]} rows LIVE log rows
 * @param {import('./ecuTables.js').Curve} curve the ECU's curve now
 * @param {string} [airModel]
 * @param {number|null} [scalar] the MAF scalar now: a LIVE row logged under another is brought to it
 * @returns {{curve: import('./ecuTables.js').Curve, lo: number, hi: number, points: number, samples: number,
 *   worstPct: number, saturated: number, twice: number}|null} `curve` with the corrections in it, `lo` and
 *   `hi` the signals it was changed between, `points` how many values moved; null where no log has the meter
 *   in it. `saturated` and `twice` count the samples left out for a meter at its ceiling and for air
 *   that passed it twice
 */
export function mafCurveCorrections(points, rows, curve, airModel = 'blend', scalar = null) {
  const samples = [];
  let saturated = 0;
  let twice = 0;
  const add = (/** @type {any} */ p, /** @type {number} */ miss, /** @type {number|undefined} */ meterPct) => {
    if (!(p.mafSig > 0) || !(p.mafRead > 0) || (p.nitrousLbMin ?? p.nitrous ?? 0) > 0 || (p.misfire ?? 0) > 0) return;
    if (p.mafSat) { saturated += 1; return; }
    if ((p.mafRevPct ?? 0) > REVERSION_SKIP_PCT) { twice += 1; return; }
    if ((p.protect ?? []).some((/** @type {string} */ k) => FUELLING.includes(k))) return;
    const ratio = airModel === 'maf' ? miss : 1 / (1 + (meterPct ?? 0) / 100);
    // The curve may have been corrected since this was logged.
    const now = read1(curve, p.mafSig);
    const scaled = scalar && p.mafScalar > 0 ? p.mafScalar / scalar : 1;
    const r = now > 0 ? (ratio * scaled * p.mafRead) / now : NaN;
    if (r > RATIO_MIN && r < RATIO_MAX) samples.push({ s: p.mafSig, r });
  };
  for (const p of points ?? []) {
    if (p.fuelLimited || p.fuelStarved || (p.cutPct ?? 0) > 0 || (!p.openLoop && p.stft == null) || !(p.afrCommanded > 0)) continue;
    add(p, (p.sensedLambda / (p.afrCommanded / 14.7)) * (1 + (p.stft ?? 0) / 100) * (1 + (p.ltft ?? 0) / 100), p.trimPct);
  }
  let prev = null;
  for (const r of rows ?? []) {
    const steady = prev && r.mafSig > 0 && Math.abs(r.mafRead / prev.mafRead - 1) < 0.05 && r.running;
    prev = r;
    if (!steady || Math.abs(r.ae ?? 0) >= 1 || (r.cut ?? 0) > 0 || !(r.lambdaTarget > 0) || !(r.sLambda > 0)) continue;
    add(r, (r.sLambda / r.lambdaTarget) * (1 + (r.stft ?? 0) / 100) * (1 + (r.ltft ?? 0) / 100), r.mafPct);
  }
  if (!samples.length) return saturated || twice ? { curve, lo: 0, hi: 0, points: 0, samples: 0, worstPct: 0, saturated, twice } : null;

  // Each value takes the samples between its neighbours, the nearer the more.
  const { x, z } = curve;
  const ratio = x.map((v, i) => {
    const l = x[i - 1] ?? v - (x[i + 1] - v);
    const h = x[i + 1] ?? v + (v - x[i - 1]);
    let sum = 0; let w = 0;
    for (const { s, r } of samples) {
      const k = s <= v ? (s - l) / (v - l) : (h - s) / (h - v);
      if (k > 0) { sum += r * k; w += k; }
    }
    return w > 0 ? sum / w : null;
  });
  // A gap between two logged signals is carried across in a straight line; past the ends nothing is known.
  const known = ratio.map((r, i) => (r == null ? -1 : i)).filter((i) => i >= 0);
  const first = known[0]; const last = known[known.length - 1];
  const out = z.map((v, i) => {
    if (i < first || i > last) return v;
    let r = ratio[i];
    if (r == null) {
      const a = /** @type {number} */ ([...known].reverse().find((k) => k < i)); const b = /** @type {number} */ (known.find((k) => k > i));
      r = /** @type {number} */ (ratio[a]) + ((/** @type {number} */ (ratio[b]) - /** @type {number} */ (ratio[a])) * (x[i] - x[a])) / (x[b] - x[a]);
    }
    return Math.round(v * r * 100) / 100;
  });
  // More signal is always more air: a step left at the edge of what was logged is levelled, not folded back.
  for (let i = first; i < out.length; i += 1) if (i > 0 && out[i] < out[i - 1]) out[i] = out[i - 1];
  const moved = out.filter((v, i) => Math.abs(v - z[i]) > 0.005).length;
  const worstPct = Math.max(...known.map((i) => Math.abs((/** @type {number} */ (ratio[i])) - 1) * 100));
  return { curve: moved ? { x: [...x], z: out } : curve, lo: x[first], hi: x[last], points: moved, samples: samples.length, worstPct, saturated, twice };
}
