/**
 * VE CORRECTION FROM LOGS — how a speed-density table is actually tuned.
 *
 * No tuner can see an engine's true volumetric efficiency. What they can see is the
 * wideband: log the car, and wherever the mixture the engine got differs from the one
 * the AFR table asked for, the ECU's air estimate was off by that ratio — too lean means
 * more air than the VE table thought. HP Tuners' VE histograms, Holley's learn and
 * Haltech's quick-tune all run on this:
 *
 *     VE_new = VE × (λ measured ÷ λ target) × (1 + fuel trims) × (MAF factor)
 *
 * The last term keeps the MAF's error out of the VE table. With the ECU blending a MAF
 * reading into its fuel, a MAF that reads wrong (a new intake housing) moves the mixture
 * too; that part belongs to the MAF calibration, and folding it into VE would have to be
 * undone the moment the MAF is fixed — which is why tuners tune the two separately.
 *
 * sorted into the cells the data was taken in, weighted by how close each sample sat to
 * each cell, and applied only where there is data. Cells the car never visited keep
 * whatever they had. Tuners apply about half, re-log, and repeat until the error is
 * within 2-3%: a histogram built from uneven samples overshoots if trusted outright.
 *
 * What is NOT data: acceleration enrichment, a cold engine's warm-up fuel, fuel cut,
 * nitrous, protection enrichment, misfires (unburnt oxygen reads lean), injectors at
 * their limit, and transients — anything where the mixture was not the VE table's doing.
 */

import { COEFF } from './coefficients.js';
import { ECU_COEFF } from './ecu/ecuCoefficients.js';
import { readTable } from './layouts.js';
import { interp2 } from './math.js';
import { LOAD, RPM } from './tables.js';

/** A cell counts once its samples' weight passes this (coefficients.js). */
const MIN_CELL_WEIGHT = COEFF.VE_FIT_MIN_CELL_WEIGHT;
/** Below this share of a sample, it says too little about a cell to count there (coefficients.js). */
const MIN_SHARE = COEFF.VE_FIT_MIN_SHARE;
/** Steady-state only: manifold pressure moving faster than this between log rows is a
 *  transient, where the wall film and the sensor lag, not the VE table, set the mixture. */
const MAX_MAP_STEP_KPA = 3;
/** Seconds after the engine catches before its log counts: the start-up flare and its fuel are
 *  still in the wideband, and they once pulled the cells beside idle the wrong way. */
const SETTLE_S = 3;
/** Warm-up fuel is on below this coolant temperature. */
const MIN_ECT_C = 75;
/** How far from the moment the exhaust left the cylinder a logged row may be and still stand
 *  for it, seconds: two steps of the 20 Hz log. A wider gap is a hole in the log. */
const MAX_PAIR_GAP_S = 0.1;

/**
 * @typedef {object} VeSample
 * @property {number} rpm
 * @property {number} mapKpa the load the ECU looked VE up by: manifold pressure as it read it,
 *   or on alpha-N the throttle opening as a share of 101.3 kPa
 * @property {number} lambdaRatio λ measured ÷ λ target: over 1 is leaner than asked
 * @property {number} trim what the fuel trims were adding, as a factor (1 = none)
 * @property {number} maf the MAF's error the ECU was applying, as a factor (1 = none)
 * @property {number} rescale the VE the row was logged against ÷ the table's VE there now
 *   (1 for a pull, which is only used while its table is the one on screen)
 * @property {number} ratio the factor the CURRENT table's VE at (rpm, mapKpa) is off by:
 *   the product of the four above
 * @property {'pull'|'live'} source
 */

/**
 * @param {Omit<VeSample, 'ratio'>} parts
 * @returns {VeSample}
 */
const sample = (parts) => ({ ...parts, ratio: parts.lambdaRatio * parts.trim * parts.maf * parts.rescale });

/**
 * Whether a protection changed the fuel the ECU meant to give, so the mixture no longer reads
 * the air estimate: EGT enrichment adds fuel, and a starved rail delivers less.
 * @param {string[]|undefined} protect
 */
const fuelledByProtection = (protect) => (protect ?? []).some((k) => k === 'egt' || k === 'fuelpressure' || k === 'nitrous lean');

/**
 * Why a logged row says nothing about the VE table, for the count the screens show beside a
 * histogram. A row is counted once, under the first reason that applies.
 * @typedef {'off'|'cold'|'cut'|'enrich'|'protection'|'nitrous'|'misfire'|'limit'|'transient'|'unpaired'|'closed'|'range'} LeftOut
 */

/** @param {Record<string, number>} left @param {LeftOut} why */
const leaveOut = (left, why) => { left[why] = (left[why] ?? 0) + 1; };

/**
 * A pull's points sorted into samples, and what was left out and why.
 *
 * @param {object[]} points the pull's points
 * @returns {{samples: VeSample[], left: Record<string, number>}}
 */
export function readPull(points) {
  const samples = [];
  /** @type {Record<string, number>} */
  const left = {};
  for (const p of points ?? []) {
    if ((!p.openLoop && p.stft == null) || !(p.sensedLambda > 0) || !(p.afrCommanded > 0)) { leaveOut(left, 'closed'); continue; }
    if ((p.nitrousLbMin ?? 0) > 0) { leaveOut(left, 'nitrous'); continue; }
    if (p.fuelLimited || p.fuelStarved || p.hpfpLimited) { leaveOut(left, 'limit'); continue; }
    if (fuelledByProtection(p.protect)) { leaveOut(left, 'protection'); continue; }
    if ((p.cutPct ?? 0) > 0) { leaveOut(left, 'cut'); continue; }
    if ((p.misfire ?? 0) > 0) { leaveOut(left, 'misfire'); continue; }
    const s = sample({
      rpm: p.rpm, mapKpa: p.ecuLoad ?? p.sensedMap ?? p.map, lambdaRatio: p.sensedLambda / (p.afrCommanded / 14.7),
      trim: (1 + (p.stft ?? 0) / 100) * (1 + (p.ltft ?? 0) / 100), maf: 1 + (p.trimPct ?? 0) / 100, rescale: 1, source: 'pull',
    });
    if (!(s.ratio > 0.6 && s.ratio < 1.6)) { leaveOut(left, 'range'); continue; }
    samples.push(s);
  }
  return { samples, left };
}

/**
 * Samples from a dyno pull. At full throttle, open loop, its mixture error is all the ECU's air
 * estimate; in closed loop the error is in the trims the point logged, as it is on LIVE. Only valid while the tables it was taken with are
 * the ones on screen — the caller drops a stale pull.
 *
 * @param {object[]} points the pull's points
 * @returns {VeSample[]}
 */
export const veSamplesFromPull = (points) => readPull(points).samples;

/**
 * The row whose exhaust the wideband was reading at row `i`.
 *
 * Exhaust takes time to reach the sensor, so the lambda on a row belongs to the speed, load,
 * target and trims of a moment before it. A row that carries `o2DelayS` says how long its gas
 * took, and `o2LagS` how far the sensor and its filter then trail; one without them is read as
 * it stands. Sorted without this, a mixture error lands in the cell the engine had already
 * moved on to.
 *
 * @param {object[]} rows LIVE log rows, in time order
 * @param {number} i
 * @returns {number} the index of that earlier row, or -1 where the log does not reach back to it
 */
export function operatingRowOf(rows, i) {
  const d = (rows[i].o2DelayS ?? 0) + (rows[i].o2LagS ?? 0);
  if (!(d > 0)) return i;
  const at = rows[i].t - d;
  let j = i;
  while (j > 0 && rows[j].t > at) j -= 1;
  if (j < i && Math.abs(rows[j + 1].t - at) < Math.abs(rows[j].t - at)) j += 1;
  return Math.abs(rows[j].t - at) <= MAX_PAIR_GAP_S ? j : -1;
}

/** The load the ECU read VE by: manifold pressure, or on alpha-N the throttle opening. */
export const ecuLoadOf = (/** @type {any} */ r) => r.ecuLoad ?? r.sMap;

/**
 * A LIVE log sorted into samples, and what was left out and why.
 *
 * @param {object[]} rows LIVE log rows
 * @param {number[][]} ve the VE table now
 * @param {import('./layouts.js').TableAxes} [axes] its breakpoints, when not the ECU Lab grid
 * @returns {{samples: VeSample[], left: Record<string, number>}}
 */
export function readLive(rows, ve, axes) {
  const log = rows ?? [];
  const samples = [];
  /** @type {Record<string, number>} */
  const left = {};
  // What each row was doing, first: the wideband's reading on a later row is sorted by this.
  let startedAt = -Infinity;
  let cutAt = -Infinity;
  const state = log.map((r, i) => {
    const prev = log[i - 1];
    if (r.running && prev && !prev.running) startedAt = r.t;
    if ((r.cut ?? 0) > 0) cutAt = r.t;
    /** @type {LeftOut|null} */
    let why = null;
    if (!r.running || r.t - startedAt < SETTLE_S || r.rpm < 600) why = 'off';
    else if (r.ect < MIN_ECT_C) why = 'cold';
    else if ((r.cut ?? 0) > 0) why = 'cut';
    else if (Math.abs(r.ae ?? 0) >= 1) why = 'enrich';
    else if (r.hpfpOut) why = 'limit';
    else if (fuelledByProtection(r.protect)) why = 'protection';
    else if ((r.nitrous ?? 0) > 0) why = 'nitrous';
    else if ((r.misfire ?? 0) > 0) why = 'misfire';
    else if (!prev || Math.abs(ecuLoadOf(r) - ecuLoadOf(prev)) > MAX_MAP_STEP_KPA) why = 'transient';
    // The air a fuel cut passed is still washing out of the wideband's filter.
    else if (r.t - cutAt < ECU_COEFF.CUT_SETTLE_S) why = 'cut';
    return why;
  });
  for (let i = 0; i < log.length; i += 1) {
    const j = operatingRowOf(log, i);
    if (j < 0) { leaveOut(left, 'unpaired'); continue; }
    if (state[j]) { leaveOut(left, state[j]); continue; }
    const r = log[j];
    const measured = log[i].sLambda;
    if (!(r.veTable > 0) || !(r.lambdaTarget > 0) || !(measured > 0)) { leaveOut(left, 'off'); continue; }
    const load = ecuLoadOf(r);
    const s = sample({
      rpm: r.rpm, mapKpa: load, lambdaRatio: measured / r.lambdaTarget,
      trim: (1 + (r.stft ?? 0) / 100) * (1 + (r.ltft ?? 0) / 100), maf: 1 + (r.mafPct ?? 0) / 100,
      rescale: r.veTable / Math.max(1, axes ? readTable(ve, axes, r.rpm, load) : interp2(ve, r.rpm, load)), source: 'live',
    });
    if (!(s.ratio > 0.6 && s.ratio < 1.6)) { leaveOut(left, 'range'); continue; }
    samples.push(s);
  }
  return { samples, left };
}

/**
 * Samples from the LIVE datalog, rescaled to the table on screen: each row logged the VE
 * the ECU was using then, so a correction already applied since is not applied twice.
 *
 * @param {object[]} rows LIVE log rows
 * @param {number[][]} ve the VE table now
 * @param {import('./layouts.js').TableAxes} [axes] its breakpoints, when not the ECU Lab grid
 * @returns {VeSample[]}
 */
export const veSamplesFromLive = (rows, ve, axes) => readLive(rows, ve, axes).samples;

/** Where a value sits between two breakpoints of an axis, clamped at its ends. */
export function bracket(axis, v) {
  const asc = axis[0] < axis[axis.length - 1];
  for (let i = 0; i < axis.length - 1; i += 1) {
    const [a, b] = [axis[i], axis[i + 1]];
    if (asc ? v <= b : v >= b) {
      const f = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return [[i, 1 - f], [i + 1, f]];
    }
  }
  return [[axis.length - 1, 1]];
}

/** How hard the fit holds a cell to its own average, per unit of its data's weight. */
const FIT_HOLD = 0.25;

/**
 * The cells solved together, not one at a time. The ECU reads every sample through up to four
 * cells blended, so what one cell must change by depends on what its neighbours change by.
 * @param {VeSample[]} samples
 * @param {number[]} rows @param {number[]} cols
 * @param {(VeCell|null)[][]} cell the per-cell averages; null where the data is too thin
 * @returns {[number, number, number][]} [row, col, factor] for every fitted cell
 */
function fitRatios(samples, rows, cols, cell, tie = new Map()) {
  const index = new Map();
  const at = [];
  cell.forEach((row, ri) => row.forEach((c, ci) => { if (c) { index.set(ri * cols.length + ci, at.length); at.push([ri, ci]); } }));
  // A cell past the end of the log solved as the cell it carries on from: one unknown.
  for (const [k, t] of tie) if (index.has(t)) index.set(k, /** @type {number} */ (index.get(t)));
  const n = at.length;
  if (!n) return [];
  const N = Array.from({ length: n }, () => new Float64Array(n));
  const b = new Float64Array(n);
  for (const s of samples) {
    const terms = [];
    let rhs = s.ratio;
    for (const [ri, wr] of bracket(rows, s.mapKpa)) {
      for (const [ci, wc] of bracket(cols, s.rpm)) {
        const w = wr * wc;
        if (w <= 0) continue;
        const k = index.get(ri * cols.length + ci);
        if (k === undefined) rhs -= w; else terms.push([k, w]);
      }
    }
    for (const [i, wi] of terms) {
      b[i] += wi * rhs;
      for (const [j, wj] of terms) N[i][j] += wi * wj;
    }
  }
  at.forEach(([ri, ci], i) => {
    const c = /** @type {VeCell} */ (cell[ri][ci]);
    N[i][i] += FIT_HOLD * c.weight;
    b[i] += FIT_HOLD * c.weight * c.ratio;
  });
  const x = solveDense(N, b);
  if (!x) return [];
  // Within what one log can say about a cell: no further than the per-cell reading itself
  // could go (veSamplesFromPull keeps 0.6 to 1.6), so a weakly tied cell cannot run away.
  return at.map(([ri, ci], i) => [ri, ci, Math.min(1.6, Math.max(0.6, x[i]))]);
}

/**
 * Gaussian elimination with partial pivoting, in place on copies. Null if singular.
 * @param {Float64Array[]} A @param {Float64Array} y
 * @returns {Float64Array|null}
 */
function solveDense(A, y) {
  const n = y.length;
  const M = A.map((r) => Float64Array.from(r));
  const v = Float64Array.from(y);
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
    for (let r = c + 1; r < n; r += 1) {
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k < n; k += 1) M[r][k] -= f * M[c][k];
      v[r] -= f * v[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = v[r];
    for (let k = r + 1; k < n; k += 1) sum -= M[r][k] * x[k];
    x[r] = sum / M[r][r];
  }
  return x;
}

/**
 * @typedef {object} VeCell
 * @property {number} ratio the correction the cell's data asks for
 * @property {number} weight how much data it rests on (about one per sample right on it)
 * @property {number} samples how many samples touched it
 * @property {number} lambdaRatio the weighted mean of each sample's part, so the
 *   calculation can be shown: ratio ≈ lambdaRatio × trim × maf × rescale
 * @property {number} trim
 * @property {number} maf
 * @property {number} rescale
 */

/**
 * The correction each cell's data asks for.
 *
 * @param {VeSample[]} samples
 * @param {import('./layouts.js').TableAxes} [axes] the VE table's breakpoints, when not the
 *   ECU Lab grid (a layout's VE is always on manifold pressure)
 * @param {number} [minHits] the least data a cell is corrected on, in samples sitting right on
 *   it; never below what a cell has always needed. A tuner raises it to leave out cells the
 *   car only brushed past.
 * @returns {{ratio: (number|null)[][], weight: number[][], cell: (VeCell|null)[][], cells: number}}
 *   `ratio[row][col]` the mean factor for a cell with enough data, else null; `cell`
 *   the same cell with the parts it was worked out from
 */
export function veCorrections(samples, axes, minHits = 0) {
  const need = Math.max(MIN_CELL_WEIGHT, minHits);
  const keys = ['ratio', 'lambdaRatio', 'trim', 'maf', 'rescale'];
  const rows = axes?.load ?? LOAD;
  const cols = axes?.rpm ?? RPM;
  const acc = rows.map(() => cols.map(() => ({ weight: 0, samples: 0, ratio: 0, lambdaRatio: 0, trim: 0, maf: 0, rescale: 0 })));
  /** Cells some sample is blended from at all, however little. */
  const touched = new Set();
  for (const s of samples) {
    for (const [ri, wr] of bracket(rows, s.mapKpa)) {
      for (const [ci, wc] of bracket(cols, s.rpm)) {
        const w = wr * wc;
        if (w > 1e-9) touched.add(ri * cols.length + ci);
        if (w < MIN_SHARE) continue;
        const a = acc[ri][ci];
        a.weight += w;
        a.samples += 1;
        for (const k of keys) a[k] += w * /** @type {any} */ (s)[k];
      }
    }
  }
  let cells = 0;
  const cell = acc.map((row) => row.map((a) => {
    if (a.weight < need) return null;
    cells += 1;
    /** @type {any} */
    const out = { weight: a.weight, samples: a.samples };
    for (const k of keys) out[k] = /** @type {any} */ (a)[k] / a.weight;
    return /** @type {VeCell} */ (out);
  }));
  // A column past the fastest a log reached (past the redline) that the ECU still blends into the
  // logged speeds carries on the last logged column's correction, as a tuner carries the trend on:
  // held still, it left a miss there that a hand edit and the next correction fought over. Cells
  // no logged point reads at all are left alone: the log says nothing about them.
  const maxRpm = samples.reduce((m, s) => Math.max(m, s.rpm), -Infinity);
  /** @type {Map<number, number>} */
  const tie = new Map();
  rows.forEach((_, ri) => {
    let last = -1;
    cols.forEach((c, ci) => { if (c <= maxRpm && cell[ri][ci]) last = ci; });
    if (last < 0) return;
    cols.forEach((c, ci) => { if (ci > last && c > maxRpm && !cell[ri][ci] && touched.has(ri * cols.length + ci)) tie.set(ri * cols.length + ci, ri * cols.length + last); });
  });
  const fitted = fitRatios(samples, rows, cols, cell, tie);
  for (const [ri, ci, r] of fitted) /** @type {any} */ (cell[ri][ci]).ratio = r;
  const ratio = cell.map((row) => row.map((c) => (c ? c.ratio : null)));
  for (const [k, t] of tie) {
    const src = ratio[Math.floor(t / cols.length)][t % cols.length];
    if (src != null) ratio[Math.floor(k / cols.length)][k % cols.length] = src;
  }
  return {
    ratio,
    weight: acc.map((row) => row.map((a) => a.weight)),
    cell,
    cells,
  };
}

/**
 * The MAF's own error across the samples, as a percentage, weighted like the cells: what
 * the MAF calibration should fix, not the VE table. Zero with no MAF in the fuel path.
 *
 * @param {VeSample[]} samples
 * @returns {number}
 */
export function mafErrorPct(samples) {
  if (!samples.length) return 0;
  return (samples.reduce((sum, s) => sum + s.maf, 0) / samples.length - 1) * 100;
}

/**
 * The table with a share of the logged correction applied to every cell that has data.
 *
 * @param {number[][]} ve
 * @param {(number|null)[][]} ratio from `veCorrections`
 * @param {number} share 0..1 — tuners apply about half, then re-log
 * @param {{min?: number, max?: number}} [limits] the table's own range
 * @returns {number[][]}
 */
export function applyVeCorrections(ve, ratio, share, { min = 10, max = 130 } = {}) {
  return ve.map((row, ri) => row.map((v, ci) => {
    const r = ratio[ri]?.[ci];
    if (r == null) return v;
    return Number(Math.min(max, Math.max(min, v * (1 + share * (r - 1)))).toFixed(1));
  }));
}

/**
 * The part of a correction that lands in one block of cells: the rest of the table is left as
 * it is. The factors stay the ones solved for every logged cell together. Solved for the block
 * alone, one cell would be asked to make up its neighbours' errors as well as its own.
 *
 * @param {(number|null)[][]} ratio from `veCorrections`
 * @param {import('./tables.js').Rect} rect ordered
 * @returns {(number|null)[][]}
 */
export function correctionsWithin(ratio, rect) {
  return ratio.map((row, ri) => row.map((r, ci) => (ri >= rect.r1 && ri <= rect.r2 && ci >= rect.c1 && ci <= rect.c2 ? r : null)));
}

/**
 * What the same log would have shown on a changed VE table: the mean size of the fuel error
 * over its samples, now and after, percent. Arithmetic on the log, not a run of the engine:
 * it shows what the correction would do before it is applied, and only a new log proves it.
 *
 * @param {VeSample[]} samples
 * @param {number[][]} ve the table now
 * @param {number[][]} next the table after
 * @param {import('./layouts.js').TableAxes} axes
 * @returns {{before: number, after: number}|null} null with no samples
 */
export function predictedError(samples, ve, next, axes) {
  if (!samples.length) return null;
  let before = 0; let after = 0;
  for (const s of samples) {
    const now = readTable(ve, axes, s.rpm, s.mapKpa);
    const then = readTable(next, axes, s.rpm, s.mapKpa);
    before += Math.abs(s.ratio - 1);
    after += Math.abs(s.ratio * (now / Math.max(1, then)) - 1);
  }
  return { before: (before / samples.length) * 100, after: (after / samples.length) * 100 };
}
