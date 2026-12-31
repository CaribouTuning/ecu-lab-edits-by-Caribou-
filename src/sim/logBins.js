/**
 * HISTOGRAMS OF A LOG on a table's own cells: how much data each cell has, and the mean and
 * the largest of whatever was logged there.
 *
 * A sample rarely sits on a breakpoint. The ECU reads it by blending the four cells round it,
 * so it counts in each of those by the same share. That is the share Correct VE from logs
 * uses (veLearn.js `bracket`), so a cell's hits here and the data its correction rests on are
 * one number.
 *
 * Knock is counted on every running row, transients and all: a tip-in that knocks is a cell
 * that knocks. Only the fuel error needs steady running (veLearn.js says why).
 */

import { COEFF } from './coefficients.js';
import { bracket, ecuLoadOf } from './veLearn.js';

/** @typedef {{rpm: number, load: number, value: number}} BinSample `load` in the axis's own unit */

/**
 * @typedef {object} BinCell
 * @property {number} hits samples' weight: one that sat right on the cell counts 1
 * @property {number} samples how many samples touched it
 * @property {number} mean weighted by each sample's share
 * @property {number} max the largest value of any sample that touched it
 */

/**
 * @param {BinSample[]} samples
 * @param {import('./layouts.js').TableAxes} axes
 * @param {number} [minHits] cells with less data than this are left empty
 * @returns {(BinCell|null)[][]} `[row][col]` against `axes`
 */
export function binSamples(samples, axes, minHits = 0) {
  const need = Math.max(COEFF.VE_FIT_MIN_CELL_WEIGHT, minHits);
  const acc = axes.load.map(() => axes.rpm.map(() => ({ hits: 0, samples: 0, sum: 0, max: -Infinity })));
  for (const s of samples) {
    for (const [ri, wr] of bracket(axes.load, s.load)) {
      for (const [ci, wc] of bracket(axes.rpm, s.rpm)) {
        const w = wr * wc;
        if (w < COEFF.VE_FIT_MIN_SHARE) continue;
        const a = acc[ri][ci];
        a.hits += w; a.samples += 1; a.sum += w * s.value; a.max = Math.max(a.max, s.value);
      }
    }
  }
  return acc.map((row) => row.map((a) => (a.hits < need ? null : { hits: a.hits, samples: a.samples, mean: a.sum / a.hits, max: a.max })));
}

/**
 * A pull point's load on a table's axis: manifold pressure as the ECU read it, or the air each
 * cylinder took where the table is indexed by that.
 * @param {any} p a pull point @param {string} unit the axis's load unit
 */
const pullLoad = (p, unit) => (unit === 'kPa' ? p.ecuLoad ?? p.sensedMap ?? p.map
  : p.airCharge == null ? null : unit === 'mg/cyl' ? p.airCharge * 1000 : p.airCharge);

/**
 * The knock retard on every point of a pull that fired.
 * @param {object[]} points
 * @param {string} [unit] the table's load unit
 * @returns {BinSample[]}
 */
export function knockFromPull(points, unit = 'kPa') {
  return (points ?? []).flatMap((/** @type {any} */ p) => {
    const load = pullLoad(p, unit);
    return load == null || (p.cutPct ?? 0) >= 100 ? [] : [{ rpm: p.rpm, load, value: p.knockPull ?? 0 }];
  });
}

/**
 * The knock retard on every running row of a LIVE log. A table indexed by the air each cylinder
 * took has nothing from a row that does not log it (`airCharge`, grams).
 * @param {object[]} rows
 * @param {string} [unit] the table's load unit
 * @returns {BinSample[]}
 */
export function knockFromLive(rows, unit = 'kPa') {
  return (rows ?? []).flatMap((/** @type {any} */ r) => {
    const load = unit === 'kPa' ? ecuLoadOf(r) : pullLoad(r, unit);
    return !r.running || r.rpm < 600 || (r.cut ?? 0) >= 100 || load == null ? [] : [{ rpm: r.rpm, load, value: r.knockRetard ?? 0 }];
  });
}

/**
 * The fuel error in the same samples Correct VE from logs reads, percent: how much leaner than
 * the target the engine ran, with what the fuel trims were hiding put back, against the VE
 * table as it stands now. The MAF's own share is still in it: this is what the mixture did,
 * not what the VE table should change by.
 * @param {import('./veLearn.js').VeSample[]} samples
 * @returns {BinSample[]}
 */
export const mixtureFrom = (samples) => samples.map((s) => ({ rpm: s.rpm, load: s.mapKpa, value: (s.lambdaRatio * s.trim * s.rescale - 1) * 100 }));
